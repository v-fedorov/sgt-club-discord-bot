/**
 * Polling service for periodic data collection
 */
const { APP_CONFIG } = require('../../config/config');
const { fetchAndProcessTours, fetchAndProcessEvents, fetchAndProcessLeaderboard, fetchAndProcessScorecard } = require('../api/parsing');
const { parseLeaderboardEnhanced, parseEnhancedScorecard, storeEnhancedData, storeEnhancedScorecard } = require('../api/enhanced-parse');
const { storeData } = require('../database/operations');
const { delay } = require('../utils/helpers');
const { notifyNewEvent } = require('../notifications/discord');

/**
 * Set up polling mechanism for comprehensive data collection
 * @param {Object} connection - Database connection
 * @param {number} pollingInterval - Polling interval in milliseconds
 * @returns {number} - Timer ID for the polling interval
 */
async function setupPolling(connection, pollingInterval = APP_CONFIG.POLLING_INTERVAL) {
  console.log(`Setting up polling mechanism with interval of ${pollingInterval/60000} minutes...`);
  
  // Function to execute polling cycle
  const pollForUpdates = async () => {
    try {
      console.log(`\n=== Starting comprehensive polling cycle at ${new Date().toLocaleString("en-US", { timeZone: "US/Eastern" })} ===`);
      
      // Define club ID from configuration
      const clubId = APP_CONFIG.DEFAULT_CLUB_ID;
      const clubName = APP_CONFIG.DEFAULT_CLUB_NAME;
      
      // Fetch and process all tours
      console.log(`Fetching tours for club ID ${clubId}...`);
      const tours = await fetchAndProcessTours(clubId);
      if (tours.length === 0) {
        console.log('No tours found, skipping rest of polling cycle.');
        return;
      }
      
      console.log(`Found ${tours.length} tours. Processing each tour...`);
      
      // Arrays to collect all data
      let allEvents = [];
      let allLeaderboards = [];
      let allScorecards = [];
      
      // Process each tour
      for (let tourIndex = 0; tourIndex < tours.length; tourIndex++) {
        const tour = tours[tourIndex];
        // console.log(`[${tourIndex + 1}/${tours.length}] Processing tour: ${tour.name} (ID: ${tour.id})`);
        
        // Add a small delay between tour processing
        if (tourIndex > 0) await delay(1000);
        
        try {
          // Fetch and process events for this tour
          const events = await fetchAndProcessEvents(tour.id);
          
          if (events.length === 0) {
            console.log(`No events found for tour ${tour.name}, skipping to next tour.`);
            continue;
          }
          
          // console.log(`Found ${events.length} events for tour ${tour.name}. Processing each event...`);
          
          // Process each event in this tour
          for (let eventIndex = 0; eventIndex < events.length; eventIndex++) {
            const event = events[eventIndex];
            console.log(`[${tourIndex + 1}/${tours.length}][${eventIndex + 1}/${events.length}] Processing event: ${event.name} (ID: ${event.id})`);
            
            // Add a small delay between event processing
            if (eventIndex > 0) await delay(500);
            
            try {
              // Check if event ID is valid
              if (!event.id) {
                console.warn(`Skipping event with invalid ID`);
                continue;
              }

              // Fetch and process leaderboard for this event
              // const leaderboardData = await fetchAndProcessLeaderboard(event.id);
              const leaderboardData = await parseLeaderboardEnhanced(event.id);

              await storeEnhancedData(connection, leaderboardData);

              // Make sure the event ID in the leaderboard matches our event ID
              // (API might redirect to a different leaderboard)
              if (leaderboardData.eventId !== event.id) {
                console.warn(`Leaderboard event ID (${leaderboardData.eventId}) doesn't match expected event ID (${event.id})`);
                // Update the event ID in the data to maintain referential integrity
                leaderboardData.eventId = event.id;
              }

              if (!leaderboardData || !leaderboardData.players || leaderboardData.players.length === 0) {
                console.log(`No players found in leaderboard for event ${event.name}, skipping to next event.`);

                const [existingEvent] = await connection.query(
                  'SELECT 1 FROM events WHERE event_id = ?',
                  [event.id]
                );

                // console.log('existingEvent', existingEvent);
                
                if (existingEvent.length === 0) {
                  await connection.query(
                    'INSERT INTO events (event_id, tour_id, event_name, venue, rounds, type, event_date, image_url) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE tour_id = VALUES(tour_id), event_name = VALUES(event_name), venue = VALUES(venue), event_date = VALUES(event_date), image_url = VALUES(image_url), rounds = VALUES(rounds), type = VALUES(type)',
                    [event.id, event.tourId, event.name, event.venue, event.totalRounds, event.eventType, event.parsedDate, event.imageUrl]
                  );
                  await notifyNewEvent(
                    event.name,
                    event.venue,
                    event.parsedDate,
                    event.imageUrl
                  );
                }

                continue;
              }
              
              // if (!leaderboardData || !leaderboardData.players || leaderboardData.players.length === 0) {
              //   console.log(`No players found in leaderboard for event ${event.name}, skipping to next event.`);

              //   // Still add the event to the collection even if no players
              //   allEvents.push(event);
              //   continue;
              // }
              
              console.log(`Found ${leaderboardData.players.length} players for event ${event.name}. Processing each player...`);
              
              // Add event to all events
              allEvents.push(event);
              
              // Add leaderboard to all leaderboards
              allLeaderboards.push(leaderboardData);
              
              // Process each player in this event
              for (let playerIndex = 0; playerIndex < leaderboardData.players.length; playerIndex++) {
                const player = leaderboardData.players[playerIndex];
                console.log(`[${tourIndex + 1}/${tours.length}][${eventIndex + 1}/${events.length}][${playerIndex + 1}/${leaderboardData.players.length}] Processing player: ${player.name} (ID: ${player.id})`);
                
                // Add a small delay between player processing
                if (playerIndex > 0) await delay(200);
                
                try {
                  // Check if player ID is valid
                  if (!player.id) {
                    console.warn(`Skipping player with invalid ID`);
                    continue;
                  }
                  // Fetch and process scorecard for this player in this event
                  // const scorecardData = await fetchAndProcessScorecard(event.id, player.id, player.isTeam);
                  const scorecardData = await parseEnhancedScorecard(event.id, player.id, player.isTeam);
                  await parseEnhancedScorecard(connection, scorecardData);
                  
                  // Add scorecard to all scorecards
                  allScorecards.push(...scorecardData);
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
      
      // Store all collected data in database
      console.log(`Storing data: ${tours.length} tours, ${allEvents.length} events, ${allLeaderboards.length} leaderboards, ${allScorecards.length} scorecards`);
      
      await storeData(connection, clubId, clubName, tours, allEvents, allLeaderboards, allScorecards);
      // await storeEnhancedData(connection, clubId, clubName, tours, allEvents, allLeaderboards, allScorecards);
      console.log(`=== Completed comprehensive polling cycle at ${new Date().toLocaleString("en-US", { timeZone: "US/Eastern" })} ===\n`);
    } catch (error) {
      console.error(`Error during polling cycle: ${error.message}`);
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
