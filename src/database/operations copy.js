/**
 * Database operations for storing and retrieving data
 */
const { validateNumeric } = require('../utils/helpers');
const { notifyHoleInOne, notifyCourseRecord } = require('../notifications/discord');

/**
 * Store leaderboard data with uniqueness per event
 * @param {Object} connection - Database connection
 * @param {Array} leaderboardsData - Array of leaderboard data objects
 * @returns {Promise<void>}
 */
async function storeLeaderboardData(connection, leaderboardsData) {
  console.log(`Processing ${leaderboardsData.length} leaderboards...`);
  
  // Group leaderboards by event_id
  const leaderboardsByEvent = {};
  
  // Group players from all leaderboards with the same event_id together
  for (const leaderboard of leaderboardsData) {
    if (!leaderboard || !leaderboard.eventId || !leaderboard.players) {
      console.log('Skipping invalid leaderboard data');
      continue;
    }
    
    if (!leaderboardsByEvent[leaderboard.eventId]) {
      leaderboardsByEvent[leaderboard.eventId] = {
        eventId: leaderboard.eventId,
        players: []
      };
    }
    
    // Add players to the event's combined leaderboard
    leaderboardsByEvent[leaderboard.eventId].players = [
      ...leaderboardsByEvent[leaderboard.eventId].players,
      ...leaderboard.players
    ];
  }
  
  // Process each unique event leaderboard
  for (const eventId in leaderboardsByEvent) {
    const combinedLeaderboard = leaderboardsByEvent[eventId];
    
    // Ensure we have unique players (no duplicates)
    const uniquePlayers = {};
    for (const player of combinedLeaderboard.players) {
      if (player && player.id) {
        // If duplicate, keep the one with the better position
        if (!uniquePlayers[player.id] || player.position < uniquePlayers[player.id].position) {
          uniquePlayers[player.id] = player;
        }
      }
    }
    
    // Convert back to array
    const dedupedPlayers = Object.values(uniquePlayers);
    console.log(`Processing leaderboard for event ID ${eventId} with ${dedupedPlayers.length} unique players`);
    
    // Insert or update the leaderboard for this event
    const [leaderboardResult] = await connection.query(
      'INSERT INTO leaderboards (event_id) VALUES (?) ON DUPLICATE KEY UPDATE event_id = VALUES(event_id)',
      [eventId]
    );
    
    // Get the leaderboard ID (either from the insert or from existing record)
    let leaderboardId;
    if (leaderboardResult.insertId) {
      leaderboardId = leaderboardResult.insertId;
      console.log(`Created new leaderboard ID ${leaderboardId} for event ID ${eventId}`);
    } else {
      // If no insert ID (because it already exists), get the ID from the database
      const [existingLeaderboard] = await connection.query(
        'SELECT leaderboard_id FROM leaderboards WHERE event_id = ?',
        [eventId]
      );
      
      if (existingLeaderboard.length > 0) {
        leaderboardId = existingLeaderboard[0].leaderboard_id;
        console.log(`Using existing leaderboard ID ${leaderboardId} for event ID ${eventId}`);
      } else {
        console.error(`Failed to get leaderboard ID for event ${eventId}`);
        continue;
      }
    }
    
    // Insert or update each player and their standing
    for (const player of dedupedPlayers) {
      // Insert player
      const validPosition = validateNumeric(player.position, 0);
      await connection.query(
        'INSERT INTO players (player_id, player_name, country_code, avatar_url, is_team) VALUES (?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE player_name = VALUES(player_name), country_code = VALUES(country_code), avatar_url = VALUES(avatar_url), is_team = VALUES(is_team)',
        [player.id, player.name, player.countryCode, player.avatarUrl, player.isTeam]
      );
      
      // Insert or update player standing
      try {
        await connection.query(
          'INSERT INTO player_standings (leaderboard_id, player_id, position, total_score, round1_score, scorecard_url) VALUES (?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE position = VALUES(position), total_score = VALUES(total_score), round1_score = VALUES(round1_score), scorecard_url = VALUES(scorecard_url)',
          [leaderboardId, player.id, validPosition, player.totalScore, player.round1Score, player.scorecardUrl]
        );
      } catch (err) {
        console.log(err);
      }
    }

    const teams = dedupedPlayers.filter(p => p.isTeam);
    const individualPlayers = dedupedPlayers.filter(p => !p.isTeam);
    
    console.log(`Stored standings for ${individualPlayers.length} players and ${teams.length} teams in leaderboard ID ${leaderboardId}`);
  }
  
  console.log(`Processed ${Object.keys(leaderboardsByEvent).length} unique event leaderboards`);
}

/**
 * Store collected data in the database
 * @param {Object} connection - Database connection
 * @param {number} clubId - Club ID
 * @param {string} clubName - Club name
 * @param {Array} toursData - Array of tour objects
 * @param {Array} eventsData - Array of event objects
 * @param {Array} leaderboardsData - Array of leaderboard objects
 * @param {Array} scorecardsData - Array of scorecard objects
 * @param enableAlerts
 * @returns {Promise<void>}
 */
async function storeData(connection, clubId, clubName, toursData, eventsData, leaderboardsData, scorecardsData, enableAlerts = true) {
  try {
    console.log('Storing data in database...');
    
    // Insert the club
    const [clubResult] = await connection.query(
      'INSERT INTO clubs (club_id, club_name) VALUES (?, ?) ON DUPLICATE KEY UPDATE club_name = VALUES(club_name)',
      [clubId, clubName]
    );
    
    console.log(`Processing ${toursData.length} tours...`);
    
    // Insert tours
    for (const tour of toursData) {
      await connection.query(
        'INSERT INTO tours (tour_id, club_id, tour_name, start_date, end_date, image_url) VALUES (?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE club_id = VALUES(club_id), tour_name = VALUES(tour_name), start_date = VALUES(start_date), end_date = VALUES(end_date), image_url = VALUES(image_url)',
        [tour.id, tour.clubId, tour.name, tour.startDate, tour.endDate, tour.imageUrl]
      );
      console.log(`Inserted tour: ${tour.name} (ID: ${tour.id})`);
    }
    
    console.log(`Processing ${eventsData.length} events...`);
    console.log(`${JSON.stringify(eventsData)}`);

    // Insert events
    for (const event of eventsData) {
      const [eventResult] = await connection.query(
        'INSERT INTO events (event_id, tour_id, event_name, venue, rounds, type, event_date, image_url) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE tour_id = VALUES(tour_id), event_name = VALUES(event_name), venue = VALUES(venue), event_date = VALUES(event_date), image_url = VALUES(image_url), rounds = VALUES(rounds), type = VALUES(type)',
          [event.id, event.tourId, event.name, event.venue, event.totalRounds, event.eventType, event.parsedDate, event.imageUrl]
      );

      if (eventResult.insertId) {
        console.log(`Inserted new event: ${event.name} (ID: ${event.id}). Sending Discord notification.`);
      } else {
        console.log(`Update event: ${event.name} (ID: ${event.id})`);
      }
    }
    
    // Convert leaderboardsData to array if it's not already
    const leaderboardsArray = Array.isArray(leaderboardsData) ? leaderboardsData : [leaderboardsData].filter(Boolean);
    
    // Process leaderboards with uniqueness per event
    await storeLeaderboardData(connection, leaderboardsArray);
    
    // Convert scorecardsData to array if it's not already
    const scorecardsArray = Array.isArray(scorecardsData) ? scorecardsData : [scorecardsData].filter(Boolean);
    
    console.log(`Processing ${scorecardsArray.length} scorecards...`);
    
    // Process each scorecard
    for (const scorecardData of scorecardsArray) {
      await processScorecardData(connection, scorecardData, enableAlerts);
    }
    
    console.log('Data stored successfully!');
  } catch (error) {
    console.error('Error storing data:', error);
    throw error;
  }
}

/**
 * Process and store a single scorecard
 * @param {Object} connection - Database connection
 * @param {Object} scorecardData - Scorecard data object
 * @param enableAlerts
 * @returns {Promise<void>}
 */
async function processScorecardData(connection, scorecardData, enableAlerts = true) {
  if (!scorecardData || !scorecardData.playerId || !scorecardData.eventId) {
    console.log('Skipping invalid scorecard data');
    return;
  }
  
  try {
    // Get player info and event details first
    const [playerRows] = await connection.query(
      'SELECT player_name, avatar_url FROM players WHERE player_id = ?',
      [scorecardData.playerId]
    );
    
    const [eventRows] = await connection.query(
      'SELECT event_name, venue, rounds FROM events WHERE event_id = ?',
      [scorecardData.eventId]
    );
    
    const playerName = playerRows.length > 0 ? playerRows[0].player_name : 'Unknown Player';
    const playerAvatarUrl = playerRows.length > 0 ? playerRows[0].avatar_url : null;
    const eventName = eventRows.length > 0 ? eventRows[0].event_name : 'Unknown Event';
    const venue = eventRows.length > 0 ? eventRows[0].venue : 'Unknown Venue';
    const eventRounds = eventRows.length > 0 ? eventRows[0].rounds : 'Unknown Venue';
    
    // Insert or update the scorecard
    const [scorecardResult] = await connection.query(
      'INSERT INTO scorecards (player_id, event_id, round_number, total_score, out_score, in_score, total_putts, total_gir) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE total_score = VALUES(total_score), out_score = VALUES(out_score), in_score = VALUES(in_score), total_putts = VALUES(total_putts), total_gir = VALUES(total_gir)',
      [
        scorecardData.playerId, 
        scorecardData.eventId,
        scorecardData.roundNumber,
        scorecardData.totalScore,
        scorecardData.outScore,
        scorecardData.inScore,
        scorecardData.totalPutts,
        scorecardData.totalGir
      ]
    );
    
    // Get the scorecard ID
    let roundData = [];
    let scorecardId;
    if (scorecardResult.insertId) {
      // It was a new scorecard
      scorecardId = scorecardResult.insertId;
      console.log(`Inserted new scorecard ID ${scorecardId} for player ${playerName} (ID: ${scorecardData.playerId}) in event ${eventName}`);
    }

    const [existingScorecardRows] = await connection.query(
      'SELECT round_number, total_score FROM sgt.scorecards WHERE player_id = ? AND event_id = ?',
      [scorecardData.playerId, scorecardData.eventId]
    );

    if (existingScorecardRows.length > 0) {
      roundData = existingScorecardRows
    } else {
      roundData.push({
        round_number: scorecardData.roundNumber,
        total_score: scorecardData.totalScore,
      })
    }

    if (enableAlerts) {
      // Check for hole-in-ones and course records
      if (scorecardId) {
        await checkForHoleInOnes(connection, scorecardData, scorecardId, playerName, venue, eventName, playerAvatarUrl);
      }
      if (roundData.length == eventRounds) {
        await checkForCourseRecord(connection, scorecardData, roundData, playerName, venue, eventName, playerAvatarUrl);
      }
    }
  } catch (error) {
    console.error(`Error processing scorecard for player ${scorecardData.playerId} in event ${scorecardData.eventId}: ${error.message}`);
  }
}

/**
 * Check if a scorecard contains any hole-in-ones
 * @param {Object} connection - Database connection
 * @param {Object} scorecardData - Scorecard data
 * @param {number} scorecardId - Scorecard ID in database
 * @param {string} playerName - Player name
 * @param {string} venue - Venue name
 * @param {string} eventName - Event name
 * @param {string} playerAvatarUrl - Player avatar URL
 * @returns {Promise<void>}
 */
async function checkForHoleInOnes(connection, scorecardData, scorecardId, playerName, venue, eventName, playerAvatarUrl) {
  // Only check if we have valid holes data
  if (!scorecardData.holes || scorecardData.holes.length === 0) return;
  
  // For each hole in the scorecard
  for (const hole of scorecardData.holes) {
    // If it's a hole-in-one
    if (hole.score === 1) {
      // Check if this hole-in-one has already been recorded
      const [existingHoleInOnes] = await connection.query(
        `SELECT * FROM hole_in_ones WHERE 
         player_id = ? AND event_id = ? AND hole_number = ?`,
        [scorecardData.playerId, scorecardData.eventId, hole.number]
      );
      
      // If this is a new hole-in-one
      if (existingHoleInOnes.length === 0) {
        // Record it in the database
        await connection.query(
          `INSERT INTO hole_in_ones 
           (player_id, event_id, scorecard_id, hole_number, par, achievement_date)
           VALUES (?, ?, ?, ?, ?, NOW())`,
          [scorecardData.playerId, scorecardData.eventId, scorecardId, hole.number, hole.par]
        );
        
        console.log(`Recorded new hole-in-one by ${playerName} on hole #${hole.number} at ${venue}`);
        
        // Send Discord notification
        notifyHoleInOne(
          playerName,
          venue,
          hole.number,
          hole.par,
          eventName,
          playerAvatarUrl
        );
      }
    }
  }
}

/**
 * Check if a scorecard represents a new course record
 * @param {Object} connection - Database connection
 * @param {Object} scorecardData - Scorecard data
 * @param {number} scorecardIds - Scorecard IDs in database
 * @param {string} playerName - Player name
 * @param {string} venue - Venue name
 * @param {string} eventName - Event name
 * @param {string} playerAvatarUrl - Player avatar URL
 * @returns {Promise<void>}
 */
async function checkForCourseRecord(connection, scorecardData, roundData, playerName, venue, eventName, playerAvatarUrl) {
  if (!scorecardData.eventId) return;
  
  const [currentRecordRows] = await connection.query(
    'SELECT cr.record_id, cr.total_score, p.player_name FROM sgt.course_records cr JOIN sgt.players p ON cr.player_id = p.player_id WHERE cr.event_id = ?',
    [scorecardData.eventId]
  );

  let currentScore = 0;

  roundData.forEach(round => {
    currentScore += round.total_score;
  })
  
  // Get the current score
  // const currentScore = scorecardData.totalScore;
  
  // Check if this is a new record (lower score is better in golf)
  let isNewRecord = false;
  let oldRecord = null;
  let oldRecordHolder = null;
  
  if (currentRecordRows.length === 0) {
    // No existing record, this is the first one
    isNewRecord = true;
    console.log(`First course record at ${venue}: ${playerName} with score ${currentScore}`);
  } else {
    oldRecord = currentRecordRows[0].total_score;
    oldRecordHolder = currentRecordRows[0].player_name;
    
    if (currentScore > 0 && currentScore < oldRecord) {
      isNewRecord = true;
      console.log(`New course record at ${venue}: ${playerName} with score ${currentScore} (previous: ${oldRecord} by ${oldRecordHolder})`);
    }
  }
  
  if (isNewRecord) {
    // Either insert new record or update existing one
    await connection.query(
      'INSERT INTO course_records (venue, total_score, player_id, event_id) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE total_score = VALUES(total_score), player_id = VALUES(player_id), event_id = VALUES(event_id), scorecard_id = VALUES(scorecard_id), record_date = CURRENT_TIMESTAMP',
      [venue, currentScore, scorecardData.playerId, scorecardData.eventId]
    );
    
    // Send Discord notification about the new record
    await notifyCourseRecord(
      playerName,
      venue,
        oldRecordHolder ? `${oldRecord} by ${oldRecordHolder}` : 'None',
      currentScore,
      roundData,
      eventName,
      playerAvatarUrl
    );
  }
}

module.exports = {
  storeData,
  storeLeaderboardData,
  processScorecardData
};
