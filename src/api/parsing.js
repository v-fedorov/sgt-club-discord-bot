/**
 * HTML data parsing functions
 */
const cheerio = require('cheerio');
const { makeApiRequest } = require('./client');
const { API_CONFIG } = require('../../config/config');
const { parseDate } = require('../utils/date');
const { validateNumeric, extractEventIdFromLeaderboardUrl, extractIdsFromScorecardUrl, safeParseInt } = require('../utils/helpers');

/**
 * Fetch and process tours data for a club
 * @param {number} clubId - The club ID
 * @returns {Promise<Array>} - Array of tour objects
 */
async function fetchAndProcessTours(clubId) {
  console.log(`Fetching tours for club ID ${clubId}...`);
  
  const url = API_CONFIG.TOURS_ENDPOINT.replace('{clubId}', clubId);
  const htmlContent = await makeApiRequest(url);
  const $ = cheerio.load(htmlContent);
  
  const tours = [];

  // const container = $('#club-data-container').first().find('.container-fluid').first();
  const container = $('.container-fluid').first();
  const tourCards = container.find('.tour-card').get();
  for (const element of tourCards) {
    const tourElement = $(element);
    const tourLink = tourElement.find('a.tour-link').attr('href');
    
    // Extract tour ID directly from the href attribute
    let tourId = null;
    if (tourLink) {
      const tourIdMatch = tourLink.match(/\/tour\/(\d+)/);
      if (tourIdMatch && tourIdMatch[1]) {
        tourId = parseInt(tourIdMatch[1]);
      }
    }
    
    // Only proceed if we have a valid tour ID
    if (tourId) {
      const tour = {
        id: tourId,
        name: tourElement.find('.text-sgt-white.text-uppercase').text().trim(),
        dateRange: tourElement.find('.text-sgt-light.text-nowrap.three-quarter-font').text().trim(),
        imageUrl: tourElement.find('.tour-image').attr('style')?.match(/url\(([^)]+)\)/)?.[1] || null,
        clubId: clubId
      };
      
      // Parse date range
      const dateRangeParts = tour.dateRange.split(' - ');
      if (dateRangeParts.length === 2) {
        tour.startDate = parseDate(dateRangeParts[0]);
        tour.endDate = parseDate(dateRangeParts[1]);
      }
      
      tours.push(tour);
    }
  };
  
  console.log(`Found ${tours.length} tours for club ID ${clubId}`);
  return tours;
}

/**
 * Fetch and process events data for a tour
 * @param {number} tourId - The tour ID
 * @param excludeOldEvents
 * @returns {Promise<Array>} - Array of event objects
 */
async function fetchAndProcessEvents(tourId, excludeOldEvents = true) {
  console.log(`Fetching events for tour ID ${tourId}...`);
  
  const url = API_CONFIG.EVENTS_ENDPOINT.replace('{tourId}', tourId);
  const htmlContent = await makeApiRequest(url);
  const $ = cheerio.load(htmlContent);
  
  const events = [];
  const hasCurrentEvents = $('.text-center.text-lg-start.text-sgt-white').length > 0;

  if (hasCurrentEvents || !excludeOldEvents) {
    const container = excludeOldEvents ? $('.container-fluid').first() : $('.container-fluid');
    const eventCards = container.find('.event-card').get(); // Convert to array

    for (const element of eventCards) {
      const eventElement = $(element);
      const eventLink = eventElement.find('a.ldr-link').attr('href');
      
      // Extract event ID directly from the href attribute
      let eventId = null;
      if (eventLink) {
        // The event link could be in format /tournament/23990
        const eventIdMatch = eventLink.match(/\/tournament\/(\d+)/);
        if (eventIdMatch && eventIdMatch[1]) {
          eventId = parseInt(eventIdMatch[1]);
        }
      }
      
      // Only proceed if we have a valid event ID
      if (eventId) {
        const tournamentData = await fetchAndProcessTournament(eventId);
        // console.log(`${JSON.stringify(tournamentData)}`)

        const event = {
          id: eventId,
          name: eventElement.find('div.text-sgt-white.text-uppercase').text().trim(),
          venue: eventElement.find('.text-sgt-light.three-quarter-font.text-uppercase').first().text().trim(),
          date: eventElement.find('.text-sgt-light.text-nowrap.three-quarter-font').text().trim(),
          imageUrl: eventElement.find('.event-image').data('lazyloadurl') || null,
          tourId: tourId,
          totalRounds: tournamentData.totalRounds,
          eventType: tournamentData.eventType
        };
        
        // Parse date
        event.parsedDate = parseDate(event.date);
        
        events.push(event);
      }
    }
  }
  
  console.log(`Found ${events.length} events for tour ID ${tourId}`);
  return events;
}

async function fetchAndProcessTournament(eventId) {
  console.log(`Fetching event config for event ID ${eventId}...`);

  const url = API_CONFIG.TOURNAMENT_ENDPOINT.replace('{eventId}', eventId);
  const htmlContent = await makeApiRequest(url);
  const $ = cheerio.load(htmlContent);

  const roundsColumn = $('.row.row-cols-3.row-cols-sm-5.px-3.px-lg-5.my-5').find('div.col.d-flex.flex-column').filter(function() {
    return $(this).find("div.three-quarter-font.text-sgt-light.text-center.mb-2").text() === "ROUNDS";
  });
  const totalRounds = roundsColumn.find('div').eq(1).text().trim()

  const eventTypeColumn = $('.row.row-cols-3.row-cols-sm-5.px-3.px-lg-5.my-5').find('div.col.d-flex.flex-column').filter(function() {
    return $(this).find("div.three-quarter-font.text-sgt-light.text-center.mb-2").text() === "EVENT TYPE";
  });
  const eventType = eventTypeColumn.find('div').eq(1).text().trim()

  console.log(`Found rounds: ${totalRounds} type: ${eventType} for event ID ${eventId}`);
  return {
    totalRounds,
    eventType,
  };
}

/**
 * Fetch and process leaderboard data for an event
 * @param {number} eventId - The event ID
 * @returns {Promise<Object>} - Object containing eventId and players array
 */
async function fetchAndProcessLeaderboard(eventId) {
  console.log(`Fetching leaderboard for event ID ${eventId}...`);

  const url = API_CONFIG.LEADERBOARD_ENDPOINT.replace('{eventId}', eventId);
  const htmlContent = await makeApiRequest(url);
  const $ = cheerio.load(htmlContent);

  // Verify we're looking at the right event leaderboard
  // Sometimes the API might redirect or return a different leaderboard
  let confirmedEventId = eventId;

  // Try to find event ID in the page if possible
  const eventLinks = $('a[href*="/tournament/"]');
  if (eventLinks.length > 0) {
    const extractedId = extractEventIdFromLeaderboardUrl(eventLinks.first().attr('href'));
    if (extractedId && extractedId !== eventId) {
      console.warn(`Warning: Requested leaderboard for event ID ${eventId}, but found event ID ${extractedId} in response`);
      confirmedEventId = extractedId;
    }
  }

  const players = [];
  let index = 0;
  const finishedInProgress = $("tr.in-progress-card").filter(function() {
    return $(this).find('td').eq(3).find('span').text().trim() === 'F';
  });
  // const finishedRounds = [...$('tr.finished-card').get(), ...finishedInProgress]
  const finishedRounds = $('tr.finished-card').get();
  // for (let i = 0; i < $('tr.finished-card').length; i++) {
  for (const element of finishedRounds) {
  // $('tr.finished-card').each((index, element) => {
    const playerElement = $(element);
    const playerName = playerElement.data('player-name').trim().replace(/ /g, " & ");
    const positionText = playerElement.find('.live-position').text().trim();
    const position = validateNumeric(parseInt(positionText, 10), index + 1);

    // Extract scorecard link for this player
    const scorecardLink = playerElement.find('a[href^="/scorecard/"]').attr('href');
    let playerId = null;
    let isTeam = false;

    // Double-check event ID from scorecard link
    if (scorecardLink) {

      const scorecardHtmlContent = await makeApiRequest(`https://simulatorgolftour.com${scorecardLink}`);
      let $ = cheerio.load(scorecardHtmlContent);
      const scorecardData = $('#scorecard-container').first().data();

      if (scorecardData && scorecardData.pid) {
        playerId = scorecardData.pid;
        isTeam = scorecardData.isTeam === 'team'
      } else {
        const ids = extractIdsFromScorecardUrl(scorecardLink);
        if (ids.eventId && ids.eventId !== confirmedEventId) {
          console.warn(`Warning: Scorecard link for player has event ID ${ids.eventId}, different from leaderboard event ID ${confirmedEventId}`);
        }
        if(ids.playerId) {
          playerId = ids.playerId;
        }
      }
    }

    // Extract the country code from the flag class
    const countryElement = playerElement.find('.player-flag');
    const countryClass = countryElement.attr('class');
    let countryCode = null;
    if (countryClass) {
      const countryMatch = countryClass.match(/fi-(\w+)/);
      if (countryMatch && countryMatch[1]) {
        countryCode = countryMatch[1];
      }
    }

    // Get round 1 score
    const round1ScoreElement = playerElement.find('.d-none.d-sm-table-cell.text-nowrap.round');
    const round1Score = round1ScoreElement.contents().first().text().trim();

    // Get total score
    const totalScore = playerElement.find('.total').text().trim();

    // Get avatar URL if available
    const avatarUrl = playerElement.find('img').data('lazyloadurl') || null;

    // Only add player if we have a valid player ID
    if (playerId) {
      players.push({
        id: playerId,
        name: playerName,
        isTeam,
        position,
        countryCode,
        round1Score,
        totalScore,
        scorecardUrl: scorecardLink,
        avatarUrl
      });
    }
    index++;
  }
  // });

  console.log(`Found ${players.length} players for event ID ${confirmedEventId}`);
  return {
    eventId: confirmedEventId,
    players
  };
}

/**
 * Fetch and process scorecard data for a player in an event
 * @param {number} eventId - The event ID
 * @param {string} playerId - The player ID
 * @param isTeam
 * @returns {Promise<Object>} - Scorecard data object
 */
async function fetchAndProcessScorecard(eventId, playerId, isTeam) {
  console.log(`Fetching scorecard for ${isTeam ? 'team' : 'player'} ID ${playerId} in event ID ${eventId}...`);
  
  try {
    // In this case, playerId might be a username string, not a numeric ID
    // The URL format takes this into account
    let url;
    let rounds = [];

    if (isTeam) {
      url = `${API_CONFIG.BASE_URL}/scorecard/${eventId}/${playerId}/team`;
    } else {
      url = API_CONFIG.SCORECARD_ENDPOINT.replace('{eventId}', eventId).replace('{playerId}', playerId);
    }

    const htmlContent = await makeApiRequest(url);
    const $ = cheerio.load(htmlContent);

    $('.card-container').each((index, element) => {
      const roundElement = $(element);
      const roundTitle = roundElement.find('.text-center.text-lg-start.text-sgt-white.mb-0').text().trim();
      const roundNumber = safeParseInt(roundTitle.split(' ')[1], 1); // Default to round 1
      
      // Get totals with NaN protection
      const outScore = safeParseInt(roundElement.find('.score-row').eq(0).find('td.highlight').eq(0).text().trim());
      const inScore = safeParseInt(roundElement.find('.score-row').eq(0).find('td.highlight').eq(1).text().trim());

      let totalScore = 0;

      const teamGrossRow = roundElement.find("tr.score-row").filter(function() {
        return $(this).find("td.text-uppercase").text() === "TEAM" && 
               $(this).find("td").eq(1).text() === "GROSS";
      });

      if (teamGrossRow.length > 0) {
        totalScore = safeParseInt(teamGrossRow.find('td.highlight').eq(2).text().trim());
      } else {
        totalScore = safeParseInt(roundElement.find('.score-row').eq(0).find('td.highlight').eq(2).text().trim());
      }
      
      const totalPutts = safeParseInt(roundElement.find('.putts-row td.highlight').eq(2).text().trim());
      const totalGir = safeParseInt(roundElement.find('.gir-row td.highlight').eq(2).text().trim());
      
      // Extract hole-by-hole data
      const holes = [];
      
      // Determine how many holes we have (typically 18)
      const holeElements = roundElement.find('.score-row').eq(0).find('.hole-score');
      const holeCount = roundElement.find('.score-row').eq(0).find('.hole-score').length;
      
      if (holeCount <= 0) {
        console.warn('No valid holes found in scorecard');
      } else if (holeCount < 18) {
        console.warn('Scorecard not updated yet, skipping');
        return;
      }
      
      for (let i = 0; i < holeElements.length; i++) {
        // Parse par value safely
        const tableIndex = i > 8 ? i + 2 : i + 1;
        const parText = roundElement.find('.par-row td').eq(tableIndex).text().trim();
        const par = safeParseInt(parText, 3); // Default to par 3 if not specified
        
        // Find the corresponding score element
        const scoreElement = holeElements.eq(i);
        let score = null;
        
        if (scoreElement.length) {
          const scoreText = scoreElement.text().trim();
          // Only set a score if we can parse a valid number
          const parsedScore = parseInt(scoreText);
          if (!isNaN(parsedScore)) {
            score = parsedScore;
          }
        }
        
        // Parse putts safely
        const puttsText = roundElement.find('.putts-row td').eq(tableIndex).text().trim();
        const putts = safeParseInt(puttsText, 0);
        
        const girElement = roundElement.find('.gir-row td').eq(tableIndex);
        const gir = girElement.hasClass('hit');
        
        holes.push({
          number: i + 1,
          par,
          score,
          putts,
          gir
        });
      }

      rounds.push({
        eventId,
        playerId,
        roundNumber,
        totalScore,
        outScore,
        inScore,
        totalPutts,
        totalGir,
        holes
      })

      console.log(`Processed scorecard for player ${playerId} in event ${eventId}: Score ${totalScore}: Round ${roundNumber}`);
    });
    
    return rounds;
  } catch (error) {
    console.error(`Error processing scorecard for player ${playerId} in event ${eventId}: ${error.message}`);
    
    // Return a minimal valid structure in case of error
    return [{
          eventId,
          playerId,
          roundNumber: 1,
          totalScore: 0,
          outScore: 0,
          inScore: 0,
          totalPutts: 0,
          totalGir: 0,
          holes: []
        }];
  }
}

module.exports = {
  fetchAndProcessTours,
  fetchAndProcessEvents,
  fetchAndProcessTournament,
  fetchAndProcessLeaderboard,
  fetchAndProcessScorecard
};
