/**
 * Main application entry point
 */
const { createConnection } = require('./src/database/connection');
const {fetchAndProcessEvents, fetchAndProcessTours,
  fetchAndProcessTournament,
  fetchAndProcessLeaderboard,
  fetchAndProcessScorecard
} = require("./src/api/parsing");
const {APP_CONFIG} = require("./config/config");
const {delay} = require("./src/utils/helpers");
const {storeData} = require("./src/database/operations");

/**
 * Main function to set up and run the system
 */
async function main() {
  try {
    console.log('Starting golf tournament data processing system...');
    
    // Create database connection
    const connection = await createConnection();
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
    console.log(`${JSON.stringify(tours)}`);

    const forceTours = [{
      "id": 1249,
      "name": "Twisted Autoputt",
      "dateRange": "Apr 1, 2025 - Oct 1, 2025",
      "imageUrl": "/public/club/tour-bg.jpg",
      "clubId": 151,
      "startDate": "2025-04-01",
      "endDate": "2025-10-01"
    }]

    // Arrays to collect all data
    let {allEvents, allLeaderboards, allScorecards} = await fetchData(tours, connection);

    await storeData(connection, clubId, clubName, tours, allEvents, allLeaderboards, allScorecards, false);
    await connection.end();
    console.log('Database connection closed. Goodbye!');
  } catch (error) {
    console.error('Error in main function:', error);
  }
}

async function fetchData(tours, connection) {
  let allEvents = [];
  let allLeaderboards = [];
  let allScorecards = [];

  for (let tourIndex = 0; tourIndex < tours.length; tourIndex++) {
    const tour = tours[tourIndex];
    if (tourIndex > 0) await delay(1000);

    try {
      // Fetch and process events for this tour
      const events = await fetchAndProcessEvents(tour.id, false);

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

          const leaderboardData = await fetchAndProcessLeaderboard(event.id);

          if (leaderboardData.eventId !== event.id) {
            console.warn(`Leaderboard event ID (${leaderboardData.eventId}) doesn't match expected event ID (${event.id})`);
            // Update the event ID in the data to maintain referential integrity
            leaderboardData.eventId = event.id;
          }

          await connection.query(
              'INSERT INTO events (event_id, tour_id, event_name, venue, rounds, type, event_date, image_url) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE tour_id = VALUES(tour_id), event_name = VALUES(event_name), venue = VALUES(venue), event_date = VALUES(event_date), image_url = VALUES(image_url), rounds = VALUES(rounds), type = VALUES(type)',
              [event.id, event.tourId, event.name, event.venue, event.totalRounds, event.eventType, event.parsedDate, event.imageUrl]
          );

          console.log(`Found ${leaderboardData.players.length} players for event ${event.name}. Processing each player...`);

          allEvents.push(event);
          allLeaderboards.push(leaderboardData);

          // Process each player in this event
          // for (let playerIndex = 0; playerIndex < leaderboardData.players.length; playerIndex++) {
          //   const player = leaderboardData.players[playerIndex];
          //   console.log(`[${tourIndex + 1}/${tours.length}][${eventIndex + 1}/${events.length}][${playerIndex + 1}/${leaderboardData.players.length}] Processing player: ${player.name} (ID: ${player.id})`);
          //
          //   // Add a small delay between player processing
          //   if (playerIndex > 0) await delay(200);
          //
          //   try {
          //     // Check if player ID is valid
          //     if (!player.id) {
          //       console.warn(`Skipping player with invalid ID`);
          //       continue;
          //     }
          //     // Fetch and process scorecard for this player in this event
          //     const scorecardData = await fetchAndProcessScorecard(event.id, player.id, player.isTeam);
          //
          //     // Add scorecard to all scorecards
          //     allScorecards.push(...scorecardData);
          //   } catch (playerError) {
          //     console.error(`Error processing scorecard for player ${player.id} in event ${event.id}: ${playerError.message}`);
          //   }
          // }
        } catch (eventError) {
          console.error(`Error processing event ${event.id}: ${eventError.message}`);
        }
      }
    } catch (tourError) {
      console.error(`Error processing tour ${tour.id}: ${tourError.message}`);
    }
  }
  return {allEvents, allLeaderboards, allScorecards};
}

// Execute the main function
main();
