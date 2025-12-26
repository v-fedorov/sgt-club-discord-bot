/**
 * Database operations for storing and retrieving data
 */
const { validateNumeric } = require('../utils/helpers');
const { notifyHoleInOne, notifyEventRecord } = require('../notifications/discord');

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
      'INSERT INTO scorecards (player_id, event_id, round_number, total_score_gross, total_score_net, out_score, in_score, total_putts, total_gir) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE total_score_gross = VALUES(total_score_gross), total_score_net = VALUES(total_score_net), out_score = VALUES(out_score), in_score = VALUES(in_score), total_putts = VALUES(total_putts), total_gir = VALUES(total_gir)',
      [
        scorecardData.playerId, 
        scorecardData.eventId,
        scorecardData.roundNumber,
        scorecardData.totalGrossScore,
        scorecardData.totalNetScore,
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
      'SELECT scorecard_id, round_number, total_score_gross, total_score_net FROM sgt.scorecards WHERE player_id = ? AND event_id = ?',
      [scorecardData.playerId, scorecardData.eventId]
    );

    if (existingScorecardRows.length > 0) {
      roundData = existingScorecardRows
      scorecardId = existingScorecardRows[0].scorecard_id
    } else {
      roundData.push({
        round_number: scorecardData.roundNumber,
        total_score_gross: scorecardData.totalGrossScore,
        total_score_net: scorecardData.totalNetScore,
      })
    }

    if (enableAlerts && scorecardData.completed) {
      // Check for hole-in-ones and course records
      console.log(scorecardData, scorecardId, playerName);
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
         player_id = ? AND event_id = ?`,
        [scorecardData.playerId, scorecardData.eventId]
      );
      
      // If this is a new hole-in-one
      if (existingHoleInOnes.length === 0) {
        // Record it in the database
        await connection.query(
          `INSERT INTO hole_in_ones 
           (player_id, event_id, scorecard_id, hole_number, par, achievement_date)
           VALUES (?, ?, ?, ?, ?, NOW())`,
          [scorecardData.playerId, scorecardData.eventId, scorecardId, hole.holeNumber, hole.par]
        );
        
        console.log(`Recorded new hole-in-one by ${playerName} on hole #${hole.holeNumber} at ${venue}`);
        
        // Send Discord notification
        notifyHoleInOne(
          playerName,
          venue,
          hole.holeNumber,
          hole.par,
          eventName,
          playerAvatarUrl,
          `https://simulatorgolftour.com/scorecard/${scorecardData.eventId}/${scorecardData.playerId}`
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
    'SELECT cr.record_id, cr.total_score_net, cr.total_score_gross, p.player_name FROM sgt.course_records cr JOIN sgt.players p ON cr.player_id = p.player_id WHERE cr.event_id = ?',
    [scorecardData.eventId]
  );

  let currentScoreGross = 0;
  let currentScoreNet = 0;

  roundData.forEach(round => {
    currentScoreGross += round.total_score_gross;
    currentScoreNet += round.total_score_net;
  })
  
  // Check if this is a new record (lower score is better in golf)
  let isNewRecord = false;
  let oldRecord = null;
  let oldRecordHolder = null;
  
  if (currentRecordRows.length === 0) {
    // No existing record, this is the first one
    isNewRecord = true;
    console.log(`First course record at ${venue}: ${playerName} with score ${currentScoreNet}`);
  } else {
    oldRecord = currentRecordRows[0].total_score_net ? currentRecordRows[0].total_score_net : currentRecordRows[0].total_score_gross;
    oldRecordHolder = currentRecordRows[0].player_name;
    
    if (currentScoreNet > 0 && currentScoreNet < oldRecord) {
      isNewRecord = true;
      console.log(`New course record at ${venue}: ${playerName} with score ${currentScoreNet} (previous: ${oldRecord} by ${oldRecordHolder})`);
    }
  }
  
  console.log(playerName, venue, oldRecord, currentScoreNet)
  if (isNewRecord) {
    // Either insert new record or update existing one
    await connection.query(
      'INSERT INTO course_records (venue, total_score_gross, total_score_net, player_id, event_id) VALUES (?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE total_score_gross = VALUES(total_score_gross), total_score_net = VALUES(total_score_net), player_id = VALUES(player_id), event_id = VALUES(event_id), scorecard_id = VALUES(scorecard_id), record_date = CURRENT_TIMESTAMP',
      [venue, currentScoreGross, currentScoreNet, scorecardData.playerId, scorecardData.eventId]
    );

    // Send Discord notification about the new record
    await notifyEventRecord(
      playerName,
      venue,
      oldRecordHolder ? `${oldRecord} by ${oldRecordHolder}` : 'None',
      currentScoreNet,
      roundData,
      eventName,
      playerAvatarUrl,
      `https://simulatorgolftour.com/scorecard/${scorecardData.eventId}/${scorecardData.playerId}`
    );
  }
}

/**
 * Enhanced database operations with team member support
 * This is an addition to the existing operations.js file
 */

// Add these functions to your existing operations.js file

/**
 * Store enhanced leaderboard data with team member handling
 * @param {Object} connection - Database connection
 * @param {Object} leaderboardData - Enhanced leaderboard data
 * @returns {Promise<void>}
 */
async function storeEnhancedLeaderboardData(connection, leaderboardData) {
  const { eventId, players, teamMemberships } = leaderboardData;
  
  // First, insert all players (both teams and individuals)
  for (const player of players) {
    await connection.query(
      `INSERT INTO players (player_id, player_name, country_code, avatar_url, is_team) 
       VALUES (?, ?, ?, ?, ?) 
       ON DUPLICATE KEY UPDATE 
         player_name = VALUES(player_name), 
         country_code = VALUES(country_code), 
         avatar_url = VALUES(avatar_url)`,
      [player.id, player.name, player.countryCode, player.avatarUrl, player.isTeam ? 1 : 0]
    );
  }
  
  // Then, create individual player records for team members
  for (const membership of teamMemberships) {
    // Check if individual player exists
    const [existingPlayer] = await connection.query(
      'SELECT player_id FROM players WHERE player_name = ? AND is_team = 0',
      [membership.memberName]
    );
    
    let individualPlayerId;
    if (existingPlayer.length > 0) {
      individualPlayerId = existingPlayer[0].player_id;
    } else {
      // Generate a new player ID for the individual
      individualPlayerId = `ind_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      
      await connection.query(
        'INSERT INTO players (player_id, player_name, is_team) VALUES (?, ?, 0)',
        [individualPlayerId, membership.memberName]
      );
      
      console.log(`Created individual player: ${membership.memberName} (ID: ${individualPlayerId})`);
    }
    
    // Verify team exists before creating membership
    const [teamExists] = await connection.query(
      'SELECT player_id FROM players WHERE player_id = ? AND is_team = 1',
      [membership.teamId]
    );
    
    if (teamExists.length === 0) {
      console.warn(`Team ${membership.teamId} does not exist, skipping team membership for ${membership.memberName}`);
      continue;
    }
    
    // Create team membership
    await connection.query(
      `INSERT INTO team_members (team_id, player_id) 
       VALUES (?, ?) 
       ON DUPLICATE KEY UPDATE is_active = 1`,
      [membership.teamId, individualPlayerId]
    );
  }
  
  // Rest of the function (create leaderboard, store standings)
  let leaderboardId;
  const [leaderboardResult] = await connection.query(
    'INSERT INTO leaderboards (event_id) VALUES (?) ON DUPLICATE KEY UPDATE event_id = VALUES(event_id)',
    [eventId]
  );
  
  if (leaderboardResult.insertId) {
    leaderboardId = leaderboardResult.insertId;
  } else {
    const [existing] = await connection.query(
      'SELECT leaderboard_id FROM leaderboards WHERE event_id = ?',
      [eventId]
    );
    leaderboardId = existing[0].leaderboard_id;
  }
  
  // Store player standings with enhanced data
  for (const player of players) {
    // Build dynamic column list based on available data
    const columns = ['leaderboard_id', 'player_id', 'position', 'total_score', 'scorecard_url'];
    const values = [leaderboardId, player.id, player.position, player.totalScore, player.scorecardUrl];
    const updateParts = ['position = VALUES(position)', 'total_score = VALUES(total_score)', 'scorecard_url = VALUES(scorecard_url)'];
    
    // Add optional columns if they exist in the schema
    const optionalColumns = [
      { name: 'round1_score', value: player.round1Score },
      { name: 'round2_score', value: player.round2Score },
      { name: 'round3_score', value: player.round3Score },
      { name: 'round4_score', value: player.round4Score },
      { name: 'today_score', value: player.todayScore },
      { name: 'thru', value: player.thru },
      { name: 'prize_money', value: player.prizeMoney },
      { name: 'points_earned', value: player.pointsEarned }
    ];
    
    // Check which columns exist in the table (only do this once per function call)
    if (!this._cachedColumns) {
      if (connection.type === 'sqlite') {
        const [tableInfo] = await connection.query(`PRAGMA table_info(player_standings)`);
        this._cachedColumns = new Set(tableInfo.map(row => row.name));
      } else {
        const [tableColumns] = await connection.query(
          `SELECT COLUMN_NAME FROM information_schema.COLUMNS 
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'player_standings'`
        );
        this._cachedColumns = new Set(tableColumns.map(row => row.COLUMN_NAME));
      }
    }
    
    // Add only existing optional columns
    for (const col of optionalColumns) {
      if (this._cachedColumns.has(col.name) && col.value !== undefined && col.value !== null) {
        columns.push(col.name);
        values.push(col.value);
        updateParts.push(`${col.name} = VALUES(${col.name})`);
      }
    }
    
    // Build and execute the query
    const placeholders = columns.map(() => '?').join(', ');
    const query = `
      INSERT INTO player_standings (${columns.join(', ')}) 
      VALUES (${placeholders})
      ON DUPLICATE KEY UPDATE ${updateParts.join(', ')}
    `;
    await connection.query(query, values);
  }
  
  console.log(`Stored ${players.length} players and ${teamMemberships.length} team memberships for event ${eventId}`);
}

/**
 * Store enhanced scorecard data with hole details
 * @param {Object} connection - Database connection
 * @param {Array} scorecardRounds - Enhanced scorecard rounds data
 * @returns {Promise<void>}
 */
async function storeEnhancedScorecard(connection, scorecardRounds) {
  // Check which columns exist in scorecards table
  const [scorecardColumns] = await connection.query(
    `SELECT COLUMN_NAME FROM information_schema.COLUMNS 
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'scorecards'`
  );
  const existingScoreCardColumns = new Set(scorecardColumns.map(row => row.COLUMN_NAME));
  
  // Check if scorecard_details table exists
  const [detailsTable] = await connection.query(
    `SELECT TABLE_NAME FROM information_schema.TABLES 
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'scorecard_details'`
  );
  const hasDetailsTable = detailsTable.length > 0;
  
  for (const round of scorecardRounds) {
    // Build dynamic column list for scorecards
    const columns = ['player_id', 'event_id', 'round_number', 'total_score_gross', 'total_score_net', 'out_score', 'in_score', 'total_putts', 'total_gir', 'completed'];
    const values = [round.playerId, round.eventId, round.roundNumber, round.totalGrossScore, round.totalNetScore, round.outScore, round.inScore, round.totalPutts, round.totalGir, round.completed];
    const updateParts = [
      'total_score_gross = VALUES(total_score_gross)',
      'total_score_net = VALUES(total_score_net)',
      'out_score = VALUES(out_score)',
      'in_score = VALUES(in_score)',
      'total_putts = VALUES(total_putts)',
      'total_gir = VALUES(total_gir)',
      'completed = VALUES(completed)'
    ];
    
    // Add optional columns if they exist
    const optionalColumns = [
      { name: 'fairways_hit', value: round.fairwaysHit },
      { name: 'fairways_possible', value: round.fairwaysPossible },
      { name: 'sand_saves', value: round.sandSaves },
      { name: 'sand_attempts', value: round.sandAttempts },
      { name: 'longest_drive', value: round.longestDrive },
      { name: 'driving_accuracy', value: round.drivingAccuracy },
      { name: 'scrambling_percentage', value: round.scramblingPercentage }
    ];
    
    for (const col of optionalColumns) {
      if (existingScoreCardColumns.has(col.name) && col.value !== undefined && col.value !== null) {
        columns.push(col.name);
        values.push(col.value);
        updateParts.push(`${col.name} = VALUES(${col.name})`);
      }
    }
    
    // Insert or update scorecard
    const placeholders = columns.map(() => '?').join(', ');
    const scorecardQuery = `
      INSERT INTO scorecards (${columns.join(', ')}) 
      VALUES (${placeholders})
      ON DUPLICATE KEY UPDATE ${updateParts.join(', ')}
    `;
    
    const [scorecardResult] = await connection.query(scorecardQuery, values);
    
    // Get scorecard ID
    let scorecardId;
    if (scorecardResult.insertId) {
      scorecardId = scorecardResult.insertId;
    } else {
      const [existing] = await connection.query(
        'SELECT scorecard_id FROM scorecards WHERE player_id = ? AND event_id = ? AND round_number = ?',
        [round.playerId, round.eventId, round.roundNumber]
      );
      if (existing.length > 0) {
        scorecardId = existing[0].scorecard_id;
      }
    }
    
    // Store hole-by-hole details if table exists and we have scorecard ID
    if (hasDetailsTable && scorecardId && round.holes && round.holes.length > 0) {
      for (const hole of round.holes) {
        if (hole.score > 0) { // Only store holes with valid scores
          await connection.query(
            `INSERT INTO scorecard_details 
             (scorecard_id, hole_number, par, gross_score, net_score, putts, gir, fairway_hit) 
             VALUES (?, ?, ?, ?, ?, ?, ?, ?) 
             ON DUPLICATE KEY UPDATE 
               gross_score = VALUES(gross_score),
               net_score = VALUES(net_score),
               putts = VALUES(putts),
               gir = VALUES(gir),
               fairway_hit = VALUES(fairway_hit)`,
            [scorecardId, hole.holeNumber, hole.par, hole.scoreGross, hole.scoreNet, hole.putts, hole.gir, hole.fairwayHit]
          );
        }
      }
    }
  }
}

/**
 * Update player statistics based on recent performance
 * @param {Object} connection - Database connection
 * @param {string} playerId - Player ID
 * @param {number} tourId - Tour ID
 * @returns {Promise<void>}
 */
async function updatePlayerStatistics(connection, playerId, tourId) {
  // Check if player_statistics table exists
  const [statsTable] = await connection.query(
    `SELECT TABLE_NAME FROM information_schema.TABLES 
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'player_statistics'`
  );
  
  if (statsTable.length === 0) {
    return; // Table doesn't exist, skip statistics update
  }
  
  // Calculate statistics for the player in this tour
  const [stats] = await connection.query(`
    SELECT 
      COUNT(DISTINCT e.event_id) as events_played,
      SUM(CASE WHEN ps.position = 1 THEN 1 ELSE 0 END) as wins,
      SUM(CASE WHEN ps.position <= 5 THEN 1 ELSE 0 END) as top_5,
      SUM(CASE WHEN ps.position <= 10 THEN 1 ELSE 0 END) as top_10,
      AVG(ps.position) as average_position,
      MIN(ps.position) as best_finish,
      MAX(ps.position) as worst_finish,
      SUM(ps.points_earned) as total_points,
      SUM(ps.prize_money) as prize_money
    FROM player_standings ps
    JOIN leaderboards l ON ps.leaderboard_id = l.leaderboard_id
    JOIN events e ON l.event_id = e.event_id
    WHERE ps.player_id = ? AND e.tour_id = ?
  `, [playerId, tourId]);
  
  if (stats.length > 0 && stats[0].events_played > 0) {
    const stat = stats[0];
    
    await connection.query(`
      INSERT INTO player_statistics 
      (player_id, tour_id, stat_date, events_played, wins, top_5, top_10, 
       average_position, best_finish, worst_finish, total_points, prize_money)
      VALUES (?, ?, CURDATE(), ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE
        events_played = VALUES(events_played),
        wins = VALUES(wins),
        top_5 = VALUES(top_5),
        top_10 = VALUES(top_10),
        average_position = VALUES(average_position),
        best_finish = VALUES(best_finish),
        worst_finish = VALUES(worst_finish),
        total_points = VALUES(total_points),
        prize_money = VALUES(prize_money)
    `, [
      playerId, tourId, stat.events_played, stat.wins || 0, stat.top_5 || 0, 
      stat.top_10 || 0, stat.average_position, stat.best_finish, stat.worst_finish,
      stat.total_points || 0, stat.prize_money || 0
    ]);
  }
}

/**
 * Track notification to prevent duplicates
 * @param {Object} connection - Database connection
 * @param {string} notificationType - Type of notification
 * @param {number} referenceId - Reference ID (event, record, etc.)
 * @param {string} referenceType - Type of reference
 * @param {string} webhookUrl - Webhook URL used
 * @param {number} responseStatus - HTTP response status
 * @returns {Promise<void>}
 */
async function trackNotification(connection, notificationType, referenceId, referenceType, webhookUrl, responseStatus) {
  // Check if notifications_sent table exists
  const [notifTable] = await connection.query(
    `SELECT TABLE_NAME FROM information_schema.TABLES 
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'notifications_sent'`
  );
  
  if (notifTable.length > 0) {
    await connection.query(
      `INSERT INTO notifications_sent 
       (notification_type, reference_id, reference_type, webhook_url, response_status) 
       VALUES (?, ?, ?, ?, ?)`,
      [notificationType, referenceId, referenceType, webhookUrl, responseStatus]
    );
  }
}

/**
 * Check if notification was already sent
 * @param {Object} connection - Database connection
 * @param {string} notificationType - Type of notification
 * @param {number} referenceId - Reference ID
 * @returns {Promise<boolean>} - True if already sent
 */
async function wasNotificationSent(connection, notificationType, referenceId) {
  // Check if notifications_sent table exists
  const [notifTable] = await connection.query(
    `SELECT TABLE_NAME FROM information_schema.TABLES 
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'notifications_sent'`
  );
  
  if (notifTable.length === 0) {
    return false; // Table doesn't exist, assume not sent
  }
  
  const [existing] = await connection.query(
    `SELECT notification_id FROM notifications_sent 
     WHERE notification_type = ? AND reference_id = ?
     AND sent_at > DATE_SUB(NOW(), INTERVAL 7 DAY)`,
    [notificationType, referenceId]
  );
  
  return existing.length > 0;
}

// Export the new functions along with existing ones
module.exports = {
  storeData,
  storeLeaderboardData,
  processScorecardData,
  storeEnhancedLeaderboardData,
  storeEnhancedScorecard,
  updatePlayerStatistics,
  trackNotification,
  wasNotificationSent
};
