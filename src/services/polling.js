/**
 * Enhanced polling service with team member support
 */
const { DB_TYPE, APP_CONFIG, API_CONFIG } = require('../../config/config');
const { 
  fetchAndProcessTours, 
  fetchAndProcessEvents, 
  fetchAndProcessLeaderboard, 
  fetchAndProcessScorecard 
} = require('../api/parsing');
const { 
  parseLeaderboardEnhanced, 
  parseEnhancedScorecard
} = require('../api/enhanced-parse'); // New enhanced parsing module
const { 
  storeData, 
  storeEnhancedData, 
  storeEnhancedLeaderboardData, 
  updatePlayerStatistics,
  storeEnhancedScorecard
} = require('../database/operations');
const { delay } = require('../utils/helpers');
const { notifyNewEvent } = require('../notifications/discord');
const { makeApiRequest } = require('../api/client');
const cheerio = require('cheerio');

/**
 * Enhanced polling mechanism with team member tracking
 * @param {Object} connection - Database connection
 * @param {number} pollingInterval - Polling interval in milliseconds
 * @returns {number} - Timer ID for the polling interval
 */
async function setupPolling(connection, pollingInterval = APP_CONFIG.POLLING_INTERVAL) {
  console.log(`Setting up enhanced polling mechanism with interval of ${pollingInterval/60000} minutes...`);
  
  // Function to execute polling cycle
  const pollForUpdates = async () => {
    try {
      console.log(`\n=== Starting enhanced polling cycle at ${new Date().toLocaleString("en-US", { timeZone: "US/Eastern" })} ===`);
      
      const clubId = APP_CONFIG.DEFAULT_CLUB_ID;
      const clubName = APP_CONFIG.DEFAULT_CLUB_NAME;

      await connection.query('INSERT IGNORE INTO clubs (club_id, club_name) VALUES (?, ?)', [clubId, clubName]);
      
      // Fetch and process all tours
      console.log(`Fetching tours for club ID ${clubId}...`);
      const tours = await fetchAndProcessTours(clubId);
      if (tours.length === 0) {
        console.log('No tours found, skipping rest of polling cycle.');
        return;
      }
      
      console.log(`Found ${tours.length} tours. Processing each tour...`);
      
      const allEvents = [];
      const allLeaderboards = [];
      const allScorecards = [];
      const allTeamMemberships = [];
      
      // Process each tour
      for (let tourIndex = 0; tourIndex < tours.length; tourIndex++) {
        const tour = tours[tourIndex];
        
        try {

          if (tour.id === '521' || tour.id === 521) {
            continue;
          }
          
          console.log(`\n[${tourIndex + 1}/${tours.length}] Processing tour: ${tour.name} (ID: ${tour.id})`);
          
          // Add delay between tours
          if (tourIndex > 0) await delay(1000);

          await connection.query(
            'INSERT INTO tours (tour_id, club_id, tour_name, start_date, end_date, image_url) VALUES (?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE club_id = VALUES(club_id), tour_name = VALUES(tour_name), start_date = VALUES(start_date), end_date = VALUES(end_date), image_url = VALUES(image_url)',
            [tour.id, tour.clubId, tour.name, tour.startDate, tour.endDate, tour.imageUrl]
          );
          console.log(`Inserted tour: ${tour.name} (ID: ${tour.id})`);
          
          // Fetch events for this tour
          const events = await fetchAndProcessEvents(tour.id);
          console.log(`Found ${events.length} events in tour ${tour.name}`);
          
          // Process each event
          for (let eventIndex = 0; eventIndex < events.length; eventIndex++) {
            const event = events[eventIndex];
            
            try {
              console.log(`\n[${tourIndex + 1}/${tours.length}][${eventIndex + 1}/${events.length}] Processing event: ${event.name} (ID: ${event.id})`);
              
              // Add delay between events
              if (eventIndex > 0) await delay(500);
              
              // Fetch enhanced leaderboard with team member parsing
              const leaderboardUrl = `https://simulatorgolftour.com/sgt-api/leaderboard/${event.id}`;
              const leaderboardHtml = await makeApiRequest(leaderboardUrl);
              const enhancedLeaderboardData = await parseLeaderboardEnhanced(leaderboardHtml, event.id);

              const [existingEvent] = await connection.query(
                'SELECT 1 FROM events WHERE event_id = ?',
                [event.id]
              );

              console.log('existingEvent', existingEvent);
              
              if (existingEvent.length === 0) {
                await connection.query(
                  'INSERT INTO events (event_id, tour_id, event_name, venue, rounds, type, event_date, image_url) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE tour_id = VALUES(tour_id), event_name = VALUES(event_name), venue = VALUES(venue), event_date = VALUES(event_date), image_url = VALUES(image_url), rounds = VALUES(rounds), type = VALUES(type)',
                  [event.id, event.tourId, event.name, event.venue, event.totalRounds, event.eventType, event.parsedDate, event.imageUrl]
                );
                // await notifyNewEvent(
                //   event.name,
                //   event.venue,
                //   event.parsedDate,
                //   event.imageUrl
                // );
              }
                
              if (!enhancedLeaderboardData || !enhancedLeaderboardData.players || enhancedLeaderboardData.players.length === 0) {
                console.log(`No players found in leaderboard for event ${event.name}, skipping to next event.`);

                continue;
              }


              await storeEnhancedLeaderboardData(connection, enhancedLeaderboardData);
              console.log(`Parsed ${enhancedLeaderboardData.players.length} players and ${enhancedLeaderboardData.teamMemberships.length} team members`);
              
              // Add event to all events
              allEvents.push(event);
              
              // Add enhanced leaderboard data
              allLeaderboards.push({
                eventId: enhancedLeaderboardData.eventId,
                players: enhancedLeaderboardData.players
              });
              
              // Collect team memberships
              allTeamMemberships.push(...enhancedLeaderboardData.teamMemberships);
              
              // Process each player's scorecard with enhanced parsing
              for (let playerIndex = 0; playerIndex < enhancedLeaderboardData.players.length; playerIndex++) {
                const player = enhancedLeaderboardData.players[playerIndex];
                console.log(`[${tourIndex + 1}/${tours.length}][${eventIndex + 1}/${events.length}][${playerIndex + 1}/${enhancedLeaderboardData.players.length}] Processing ${player.isTeam ? 'team' : 'player'}: ${player.name} (ID: ${player.id})`);
                
                // Add a small delay between player processing
                if (playerIndex > 0) await delay(200);
                
                try {
                  if (!player.id) {
                    console.warn(`Skipping player with invalid ID`);
                    continue;
                  }

                  await updatePlayerStatistics(connection, player.id, tour.id);
                  
                  // Fetch enhanced scorecard data
                  const scorecardUrl = player.isTeam 
                    ? `${API_CONFIG.BASE_URL}/scorecard/${event.id}/${player.id}/team`
                    : API_CONFIG.SCORECARD_ENDPOINT
                        .replace('{eventId}', event.id)
                        .replace('{playerId}', player.id);
                  
                  const scorecardHtml = await makeApiRequest(scorecardUrl);
                  const enhancedScorecardData = await parseEnhancedScorecard(scorecardHtml, event.id, player.id, player.isTeam, player.completed);
                  
                  await storeEnhancedScorecard(connection, enhancedScorecardData)
                  // Add enhanced scorecard data
                  for (const roundData of enhancedScorecardData) {
                    allScorecards.push({
                      ...roundData,
                      playerName: player.name,
                      eventName: event.name,
                      venue: event.venue,
                      isTeam: player.isTeam,
                      completed: player.completed
                    });
                  }
                } catch (playerError) {
                  console.error(`Error processing scorecard for player ${player.id} in event ${event.id}: ${playerError.message}`);
                }
              }
            } catch (eventError) {
              console.error(`Error processing event ${event.id}: ${eventError.message}`);
            }
          }
        } catch (tourError) {
          console.error(`Error processing tour ${tour.id}: ${tourError.message}`);
        }
      }
      
      // Store all collected data with enhanced team support
      console.log(`\n=== Storing enhanced data ===`);
      console.log(`Tours: ${tours.length}`);
      console.log(`Events: ${allEvents.length}`);
      console.log(`Leaderboards: ${allLeaderboards.length}`);
      console.log(`Scorecards: ${allScorecards.length}`);
      console.log(`Team memberships: ${allTeamMemberships.length}`);
      
      // First, ensure all individual players exist for team members
      const uniqueTeamMembers = new Map();
      for (const membership of allTeamMemberships) {
        const key = membership.memberName;
        if (!uniqueTeamMembers.has(key)) {
          uniqueTeamMembers.set(key, membership);
        }
      }
      
      console.log(`\nProcessing ${uniqueTeamMembers.size} unique team members...`);
      
      // Create individual player records for team members
      for (const [memberName, membership] of uniqueTeamMembers) {
        try {
          // Check if player already exists
          const [existingPlayer] = await connection.query(
            'SELECT player_id FROM players WHERE player_name = ? AND is_team = 0',
            [memberName]
          );
          
          if (existingPlayer.length === 0) {
            // Create new individual player
            const individualPlayerId = `ind_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
            await connection.query(
              'INSERT INTO players (player_id, player_name, is_team) VALUES (?, ?, 0)',
              [individualPlayerId, memberName]
            );
            console.log(`Created individual player: ${memberName} (ID: ${individualPlayerId})`);
          }
        } catch (error) {
          console.error(`Error creating individual player ${memberName}: ${error.message}`);
        }
      }
      
      // Store base data using existing method
      await storeData(connection, clubId, clubName, tours, allEvents, allLeaderboards, allScorecards);
      
      // Store team memberships
      console.log(`\nStoring team memberships...`);
      for (const membership of allTeamMemberships) {
        try {
          // Get the individual player ID
          const [playerResult] = await connection.query(
            'SELECT player_id FROM players WHERE player_name = ? AND is_team = 0',
            [membership.memberName]
          );
          
          if (playerResult.length > 0) {
            const individualPlayerId = playerResult[0].player_id;
            
            // Create team membership
            await connection.query(
              `INSERT INTO team_members (team_id, player_id) 
               VALUES (?, ?) 
               ON DUPLICATE KEY UPDATE is_active = TRUE`,
              [membership.teamId, individualPlayerId]
            );
          }
        } catch (error) {
          console.error(`Error storing team membership: ${error.message}`);
        }
      }
      
      // Store enhanced scorecard details (if scorecard_details table exists)
      // const [tables] = await connection.query(
      //   "SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'scorecard_details'"
      // );

      const [tables] = await connection.query(
        DB_TYPE === 'sqlite' ? `SELECT name FROM sqlite_master WHERE type='table' AND name='scorecard_details'` : `SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'scorecard_details'`
      );
      
      if (tables.length > 0) {
        console.log(`\nStoring enhanced scorecard details...`);
        let detailsStored = 0;
        
        for (const scorecard of allScorecards) {
          if (scorecard.holes && scorecard.holes.length > 0) {
            try {
              // Get the scorecard ID
              const [scorecardResult] = await connection.query(
                'SELECT scorecard_id FROM scorecards WHERE player_id = ? AND event_id = ? AND round_number = ?',
                [scorecard.playerId, scorecard.eventId, scorecard.roundNumber]
              );
              
              if (scorecardResult.length > 0) {
                const scorecardId = scorecardResult[0].scorecard_id;
                
                // Store hole details
                for (const hole of scorecard.holes) {
                  await connection.query(
                    `INSERT INTO scorecard_details 
                     (scorecard_id, hole_number, par, gross_score, net_score, putts, gir) 
                     VALUES (?, ?, ?, ?, ?, ?, ?) 
                     ON DUPLICATE KEY UPDATE 
                       gross_score = VALUES(gross_score),
                       net_score = VALUES(net_score),
                       putts = VALUES(putts),
                       gir = VALUES(gir)`,
                    [scorecardId, hole.holeNumber, hole.par, hole.scoreGross, hole.scoreNet, hole.putts, hole.gir]
                  );
                  detailsStored++;
                }
              }
            } catch (error) {
              console.error(`Error storing scorecard details: ${error.message}`);
            }
          }
        }
        
        console.log(`Stored ${detailsStored} hole details`);
      }
      
      console.log(`\n=== Completed enhanced polling cycle at ${new Date().toLocaleString("en-US", { timeZone: "US/Eastern" })} ===\n`);
    } catch (error) {
      console.error(`Error during enhanced polling cycle: ${error.message}`);
      console.error(error.stack);
    }
  };
  
  // Execute once immediately
  await pollForUpdates();
  
  // Set up recurring polling
  return setInterval(pollForUpdates, pollingInterval);
}

module.exports = {
  setupPolling
};
