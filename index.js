const fs = require('fs');
const cheerio = require('cheerio');
const mysql = require('mysql2/promise');
const fetch = require('node-fetch');

// Database configuration
const dbConfig = {
  host: '45.79.154.164',
  user: 'walmartpe',
  password: '6PLMfgd7ZkEd!',
  database: 'sgt'
};

// Discord webhook configuration
const DISCORD_WEBHOOK_GENERAL = 'https://discord.com/api/webhooks/1351168110056701962/b4RFYAjWcRHR2pxjTqCVRa9Ut5cUfn1fuHFQtHA23SEi_nFMFu6aIXI2Yh03zosID0si';
const DISCORD_WEBHOOK_URL = 'https://discord.com/api/webhooks/1351739028755447971/sTTF-ohxmsE8qRmBbN31UBkIR2mQWZQdUBTe2afK04GUkPLGlD59voRJSRk-aJyODfWe';
// testing webhook
// const DISCORD_WEBHOOK_URL = 'https://discord.com/api/webhooks/1351069450564014082/yv2qCjVUxayTWEsPHDVdUaiEaVNsVyGezK4JKQ9aiLbOx-e5zENI6U42OHJzcyhDKt0O';

// API Endpoints (derived from HAR files)
const API_BASE_URL = 'https://simulatorgolftour.com/sgt-api';
const TOURS_ENDPOINT = `${API_BASE_URL}/club/{clubId}/tours`;
const EVENTS_ENDPOINT = `${API_BASE_URL}/tour/{tourId}/events`;
const LEADERBOARD_ENDPOINT = `${API_BASE_URL}/leaderboard/{eventId}`;
const SCORECARD_ENDPOINT = `${API_BASE_URL}/scorecard/{eventId}/{playerId}/indv`;

// Helper function to parse date strings
function parseDate(dateStr) {
  const months = {
    'Jan': '01', 'Feb': '02', 'Mar': '03', 'Apr': '04', 'May': '05', 'Jun': '06',
    'Jul': '07', 'Aug': '08', 'Sep': '09', 'Oct': '10', 'Nov': '11', 'Dec': '12'
  };
  
  const parts = dateStr.trim().split(' ');
  if (parts.length === 3) {
    const month = months[parts[0]];
    const day = parts[1].replace(',', '').padStart(2, '0');
    const year = parts[2];
    return `${year}-${month}-${day}`;
  }
  return null;
}

// Function to make API request with appropriate headers
async function makeApiRequest(url) {
  console.log(`Making API request to: ${url}`);
  
  try {
    // Common headers observed in the HAR files
    const headers = {
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7',
      'Accept-Language': 'en-US,en;q=0.9',
      'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36'
    };
    
    // Add a cache-busting parameter like seen in the HAR files
    const cacheBuster = Date.now();
    const urlWithCache = url.includes('?') ? `${url}&_=${cacheBuster}` : `${url}?_=${cacheBuster}`;
    
    const response = await fetch(urlWithCache, {
      method: 'GET',
      headers: headers,
      redirect: 'follow'
    });
    
    if (!response.ok) {
      throw new Error(`HTTP request failed with status: ${response.status}`);
    }
    
    const content = await response.text();
    return content;
  } catch (error) {
    console.error(`Error making API request to ${url}: ${error.message}`);
    throw error;
  }
}

// Function to process tours data
async function fetchAndProcessTours(clubId) {
  console.log(`Fetching tours for club ID ${clubId}...`);
  
  const url = TOURS_ENDPOINT.replace('{clubId}', clubId);
  const htmlContent = await makeApiRequest(url);
  const $ = cheerio.load(htmlContent);
  
  const tours = [];
  
  $('.tour-card').each((index, element) => {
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
  });
  
  console.log(`Found ${tours.length} tours for club ID ${clubId}`);
  return tours;
}

// Function to process events data
async function fetchAndProcessEvents(tourId) {
  console.log(`Fetching events for tour ID ${tourId}...`);
  
  const url = EVENTS_ENDPOINT.replace('{tourId}', tourId);
  const htmlContent = await makeApiRequest(url);
  const $ = cheerio.load(htmlContent);
  
  const events = [];
  
  // $('.event-card').each((index, element) => {
  $('.container-fluid').first().find('.event-card').each((index, element) => {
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
      const event = {
        id: eventId,
        name: eventElement.find('.text-sgt-white.text-uppercase').text().trim(),
        venue: eventElement.find('.text-sgt-light.three-quarter-font.text-uppercase').first().text().trim(),
        date: eventElement.find('.text-sgt-light.text-nowrap.three-quarter-font').text().trim(),
        imageUrl: eventElement.find('.event-image').data('lazyloadurl') || null,
        tourId: tourId
      };
      
      // Parse date
      event.parsedDate = parseDate(event.date);
      
      events.push(event);
    }
  });
  
  console.log(`Found ${events.length} events for tour ID ${tourId}`);
  return events;
}

// Function to extract the event ID from leaderboard URL
function extractEventIdFromLeaderboardUrl(url) {
  if (!url) return null;
  
  // For leaderboard URLs like /tournament/23990 or /leaderboard/23990
  const tournamentMatch = url.match(/\/tournament\/(\d+)/);
  if (tournamentMatch && tournamentMatch[1]) {
    return parseInt(tournamentMatch[1]);
  }
  
  const leaderboardMatch = url.match(/\/leaderboard\/(\d+)/);
  if (leaderboardMatch && leaderboardMatch[1]) {
    return parseInt(leaderboardMatch[1]);
  }
  
  return null;
}

// Function to extract player IDs and scorecard IDs from URLs
function extractIdsFromScorecardUrl(url) {
  if (!url) return { eventId: null, playerId: null };
  
  // For scorecard URLs like /scorecard/23990/11061
  const match = url.match(/\/scorecard\/(\d+)\/([^\/]+)/);
  if (match && match.length >= 3) {
    return {
      eventId: parseInt(match[1]),
      playerId: match[2]
    };
  }
  
  return { eventId: null, playerId: null };
}

// Helper function to validate a numeric value and provide a default
function validateNumeric(value, defaultValue = 0) {
  // Check if the value is a number and not NaN
  if (typeof value === 'number' && !isNaN(value)) {
    return value;
  }
  
  // Try to parse it as a number if it's a string
  if (typeof value === 'string') {
    const parsed = parseInt(value, 10);
    if (!isNaN(parsed)) {
      return parsed;
    }
  }
  
  // Return the default value if all else fails
  return defaultValue;
}

// Updated function to process leaderboard data
async function fetchAndProcessLeaderboard(eventId) {
  console.log(`Fetching leaderboard for event ID ${eventId}...`);
  
  const url = LEADERBOARD_ENDPOINT.replace('{eventId}', eventId);
  const htmlContent = await makeApiRequest(url);
  const $ = cheerio.load(htmlContent);
  
  // Verify we're looking at the right event leaderboard
  // Sometimes the API might redirect or return a different leaderboard
  let confirmedEventId = eventId;
  
  // Try to find event ID in the page if possible
  // This might be in breadcrumbs, header links, etc.
  const eventLinks = $('a[href*="/tournament/"]');
  if (eventLinks.length > 0) {
    const extractedId = extractEventIdFromLeaderboardUrl(eventLinks.first().attr('href'));
    if (extractedId && extractedId !== eventId) {
      console.warn(`Warning: Requested leaderboard for event ID ${eventId}, but found event ID ${extractedId} in response`);
      confirmedEventId = extractedId;
    }
  }
  
  const players = [];
  
  $('tr.finished-card').each((index, element) => {
    const playerElement = $(element);
    const playerName = playerElement.data('player-name');
    // const position = parseInt(playerElement.find('.live-position').text().trim());
    const positionText = playerElement.find('.live-position').text().trim();
    const position = validateNumeric(parseInt(positionText, 10), index + 1); 
    
    // // Extract player ID from profile link
    // const playerProfileLink = playerElement.find('a[href^="/profile/"]').attr('href');
    // let playerName = null;
    // if (playerProfileLink) {
    //   // The profile link is in format /profile/username
    //   playerName = playerProfileLink.split('/').pop();
    // }
    
    // Extract scorecard link for this player
    const scorecardLink = playerElement.find('a[href^="/scorecard/"]').attr('href');
    let playerId = null;
    // Double-check event ID from scorecard link
    if (scorecardLink) {
      const ids = extractIdsFromScorecardUrl(scorecardLink);
      if (ids.eventId && ids.eventId !== confirmedEventId) {
        console.warn(`Warning: Scorecard link for player ${playerId} has event ID ${ids.eventId}, different from leaderboard event ID ${confirmedEventId}`);
      }
      if(ids.playerId) {
        playerId = ids.playerId;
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
        position,
        countryCode,
        round1Score,
        totalScore,
        scorecardUrl: scorecardLink,
        avatarUrl
      });
    }
  });
  
  console.log(`Found ${players.length} players for event ID ${confirmedEventId}`);
  return {
    eventId: confirmedEventId,
    players
  };
}

// Function to safely parse integers with default value for NaN
function safeParseInt(value, defaultValue = 0) {
  const parsed = parseInt(value);
  return isNaN(parsed) ? defaultValue : parsed;
}

// Function to process scorecard data
async function fetchAndProcessScorecard(eventId, playerId) {
  console.log(`Fetching scorecard for player ID ${playerId} in event ID ${eventId}...`);
  
  try {
    // In this case, playerId might be a username string, not a numeric ID
    // The URL format takes this into account
    let url;
    const mainHtmlContent = await makeApiRequest(`https://simulatorgolftour.com/scorecard/${eventId}/${playerId}`);
    let $ = cheerio.load(mainHtmlContent);
    const scorecardData = $('#scorecard-container').first().data();

    if (scorecardData && scorecardData.isTeam === 'team') {
      url = SCORECARD_ENDPOINT_TEAM.replace('{eventId}', scorecardData.tid).replace('{teamId}', scorecardData.pid);
    } else {
      url = SCORECARD_ENDPOINT.replace('{eventId}', scorecardData.tid).replace('{playerId}', scorecardData.pid);
    }

    // const url = SCORECARD_ENDPOINT.replace('{eventId}', eventId).replace('{playerId}', playerId);
    const htmlContent = await makeApiRequest(url);
    $ = cheerio.load(htmlContent);
    
    // Parse the main scorecard info
    const roundTitle = $('.text-center.text-lg-start.text-sgt-white.mb-0').text().trim();
    const roundNumber = safeParseInt(roundTitle.split(' ')[1], 1); // Default to round 1
    
    // Get totals with NaN protection
    const outScore = safeParseInt($('.score-row').eq(0).find('td.highlight').eq(0).text().trim());
    const inScore = safeParseInt($('.score-row').eq(0).find('td.highlight').eq(1).text().trim());
    const totalScore = safeParseInt($('.score-row').eq(0).find('td.highlight').eq(2).text().trim());
    
    const totalPutts = safeParseInt($('.putts-row td.highlight').eq(2).text().trim());
    const totalGir = safeParseInt($('.gir-row td.highlight').eq(2).text().trim());
    
    // Extract hole-by-hole data
    const holes = [];
    
    // Determine how many holes we have (typically 18)
    // const holeCount = $('.hole-row td').length - 3; // Subtract HOLE, OUT, IN, TOT columns
    const holeElements = $('.score-row').eq(0).find('.hole-score');
    const holeCount = $('.score-row').eq(0).find('.hole-score').length;
    
    if (holeCount <= 0) {
      console.warn('No valid holes found in scorecard');
    }
    
    for (let i = 0; i < holeElements.length; i++) {
      // Parse par value safely
      const tableIndex = i > 8 ? i + 2 : i + 1
      const parText = $('.par-row td').eq(tableIndex).text().trim();
      const par = safeParseInt(parText, 3); // Default to par 3 if not specified
      
      // Find the corresponding score element
      // const scoreElement = $('.score-row').eq(0).find('td').eq(i).find('.hole-score');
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
      const puttsText = $('.putts-row td').eq(tableIndex).text().trim();
      const putts = safeParseInt(puttsText, 0);
      
      const girElement = $('.gir-row td').eq(tableIndex);
      const gir = girElement.hasClass('hit');
      
      holes.push({
        number: i + 1,
        par,
        score,
        putts,
        gir
      });
    }
    
    console.log(`Processed scorecard for player ${playerId} in event ${eventId}: Score ${totalScore}`);
    
    return {
      eventId,
      playerId,
      roundNumber,
      totalScore,
      outScore,
      inScore,
      totalPutts,
      totalGir,
      holes
    };
  } catch (error) {
    console.error(`Error processing scorecard for player ${playerId} in event ${eventId}: ${error.message}`);
    
    // Return a minimal valid structure in case of error
    return {
      eventId,
      playerId,
      roundNumber: 1,
      totalScore: 0,
      outScore: 0,
      inScore: 0,
      totalPutts: 0,
      totalGir: 0,
      holes: []
    };
  }
}

// Function to test a Discord webhook with minimal content
async function testDiscordWebhook(webhookUrl) {
  try {
    console.log('Testing Discord webhook with minimal content...');
    
    // Simple test message
    const testMessage = {
      content: "Test message from golf tournament system"
    };
    
    console.log('Sending test message:', JSON.stringify(testMessage));
    
    // Send the webhook with minimal content
    const response = await fetch(webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(testMessage)
    });
    
    const responseText = await response.text();
    console.log(`Response status: ${response.status}`);
    console.log(`Response text: ${responseText}`);
    
    if (!response.ok) {
      throw new Error(`Discord webhook test failed: ${response.status} ${response.statusText}\nResponse: ${responseText}`);
    }
    
    console.log('Discord webhook test successful!');
    return true;
  } catch (error) {
    console.error('Error testing Discord webhook:', error);
    return false;
  }
}

// Expand the webhook queue to handle different notification types
const webhookQueue = (() => {
  const queue = [];
  let processing = false;
  const waitTime = 2500; // 2.5 seconds between webhook sends
  
  // Process the next item in the queue
  const processNext = async () => {
    if (queue.length === 0) {
      processing = false;
      return;
    }
    
    processing = true;
    const item = queue.shift();
    
    try {
      if (item.type === 'hole-in-one') {
        await sendHoleInOneNotification(
          item.playerName, 
          item.venue, 
          item.holeNumber, 
          item.par, 
          item.eventName, 
          item.playerAvatarUrl
        );
      } else if (item.type === 'event-added') {
        await sendNewEventNotification(
          item.eventName,
          item.venue, 
          item.eventDate, 
          item.eventImageUrl
        );
      } else {
        // Default to course record notification
        await sendCourseRecordNotification(
          item.playerName, 
          item.venue, 
          item.oldRecord, 
          item.newRecord, 
          item.eventName, 
          item.playerAvatarUrl
        );
      }
    } catch (error) {
      console.error('Error in webhook queue processor:', error);
    }
    
    // Wait before processing next item
    setTimeout(() => {
      processNext();
    }, waitTime);
  };
  
  // Add a notification to the queue
  return {
    addToQueue: (item) => {
      console.log(`Queueing webhook for ${item.type || 'course record'} by ${item.playerName} at ${item.venue}`);
      queue.push(item);
      
      if (!processing) {
        processNext();
      }
    }
  };
})();

// Update the notification functions to work with the expanded queue
function notifyCourseRecord(playerName, venue, oldRecord, newRecord, eventName, playerAvatarUrl) {
  webhookQueue.addToQueue({
    type: 'course-record',
    playerName,
    venue,
    oldRecord,
    newRecord,
    eventName,
    playerAvatarUrl
  });
}

function notifyHoleInOne(playerName, venue, holeNumber, par, eventName, playerAvatarUrl) {
  webhookQueue.addToQueue({
    type: 'hole-in-one',
    playerName,
    venue,
    holeNumber,
    par,
    eventName,
    playerAvatarUrl
  });
}

function notifyNewEvent(eventName, venue, eventDate, eventImageUrl) {
  webhookQueue.addToQueue({
    type: 'event-added',
    eventName,
    venue,
    eventDate,
    eventImageUrl
  });
}

// Function to send Discord webhook notification for hole-in-one
async function sendHoleInOneNotification(playerName, venue, holeNumber, par, eventName, playerAvatarUrl) {
  console.log(`Sending Discord notification for hole-in-one at ${venue}, hole #${holeNumber}: ${playerName}`);
  
  try {
    // Validate inputs to prevent null/undefined values
    playerName = playerName || 'Unknown Player';
    venue = venue || 'Unknown Course';
    eventName = eventName || 'Tournament';
    holeNumber = holeNumber || '?';
    par = par || 3;
    
    // Make sure avatar URL is absolute
    if (playerAvatarUrl && !playerAvatarUrl.startsWith('http')) {
      playerAvatarUrl = `https://simulatorgolftour.com${playerAvatarUrl.startsWith('/') ? '' : '/'}${playerAvatarUrl}`;
    }
    
    // Create a specially formatted embed for hole-in-one notifications
    const holeInOneEmbed = {
      content: null,
      embeds: [{
          title: "🎯 HOLE IN ONE! 🎯",
          description: `${playerName} just scored an ace at ${venue}!`,
          color: 16737792, // Gold color in decimal (0xFF8C00)
          fields: [
            {
              name: "Player",
              value: String(playerName).substring(0, 256),
              inline: true
            },
            {
              name: "Course",
              value: String(venue).substring(0, 256),
              inline: true
            },
            {
              name: "Tournament",
              value: String(eventName).substring(0, 256),
              inline: true
            },
            {
              name: "Hole",
              value: `#${holeNumber} (Par ${par})`,
              inline: true
            },
            {
              name: "Date",
              value: new Date().toLocaleDateString(),
              inline: true
            }
          ],
          thumbnail: {
            url: playerAvatarUrl ? 'https://simulatorgolftour.com' + playerAvatarUrl.replace('https://simulatorgolftour.com', '') : 'https://simulatorgolftour.com/public/assets/images/avatar/default-avatar.jpg'
          },
          footer: {
            text: 'Twisted Sticks Golf Club'
          },
          timestamp: new Date().toISOString()
        }]
    };

    console.log(JSON.stringify(holeInOneEmbed))
    
    // Send the webhook
    const response = await fetch(DISCORD_WEBHOOK_GENERAL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(holeInOneEmbed)
    });
    
    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Discord webhook failed: ${response.status} ${response.statusText}\nResponse: ${errorText}`);
    }
    
    console.log('Hole-in-one notification sent successfully!');
  } catch (error) {
    console.error('Error sending hole-in-one notification:', error);
  }
}

// Function to send Discord webhook notification for new course record with rate limiting
async function sendCourseRecordNotification(playerName, venue, oldRecord, newRecord, eventName, playerAvatarUrl) {
  console.log(`Queueing Discord notification for new course record at ${venue}: ${playerName} scored ${newRecord}`);
  
  try {
    const message = {
      content: null,
      embeds: [{
        title: '🏆 New Course Leader! 🏆',
        description: `${playerName} has set a new low score at ${venue}!`,
        color: 65280, // Green color in decimal (0x00FF00 in hex)
        fields: [
          {
            name: 'Player',
            value: playerName,
            inline: true
          },
          {
            name: 'Venue',
            value: venue,
            inline: true
          },
          {
            name: 'Tournament',
            value: eventName,
            inline: true
          },
          {
            name: 'New Score',
            value: `${newRecord}`,
            inline: true
          },
          {
            name: 'Previous Score',
            value: `${oldRecord === null ? 'None' : oldRecord}`,
            inline: true
          }
        ],
        thumbnail: {
          url: playerAvatarUrl ? 'https://simulatorgolftour.com' + playerAvatarUrl.replace('https://simulatorgolftour.com', '') : 'https://simulatorgolftour.com/public/assets/images/avatar/default-avatar.jpg'
        },
        footer: {
          text: 'Twisted Sticks Golf Club'
        },
        timestamp: new Date().toISOString()
      }]
    };
    
    // Send the webhook
    const response = await fetch(DISCORD_WEBHOOK_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(message)
    });
    
    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Discord webhook failed: ${response.status} ${response.statusText}\nResponse: ${errorText}`);
    }
    
    console.log(`Discord notification for ${playerName} at ${venue} queued successfully!`);
  } catch (error) {
    console.error('Error queueing Discord notification:', error);
  }
}

async function sendNewEventNotification(eventName, venue, eventDate, eventImageUrl) {
  console.log(`Queueing Discord notification for new event ${eventName} at ${venue}`);
  
  try {
    const message = {
      content: null,
      embeds: [{
        title: '🎟️ New Event! 🎟️',
        description: `${eventName} been added at ${venue}!`,
        color: 65280, // Green color in decimal (0x00FF00 in hex)
        fields: [
          {
            name: 'Event',
            value: eventName,
            inline: true
          },
          {
            name: 'Venue',
            value: venue,
            inline: true
          },
          {
            name: 'End Date',
            value: eventDate,
            inline: true
          }
        ],
        image: {
          url: eventImageUrl ? 'https://simulatorgolftour.com' + eventImageUrl.replace('https://simulatorgolftour.com', '') : 'https://simulatorgolftour.com/public/club/tour-bg.jpg'
        },
        footer: {
          text: 'Twisted Sticks Golf Club'
        },
        timestamp: new Date().toISOString()
      }]
    };
    
    // Send the webhook
    const response = await fetch(DISCORD_WEBHOOK_GENERAL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(message)
    });
    
    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Discord webhook failed: ${response.status} ${response.statusText}\nResponse: ${errorText}`);
    }
    
    console.log(`Discord notification for ${eventName} at ${venue} queued successfully!`);
  } catch (error) {
    console.error('Error queueing Discord notification:', error);
  }
}

// Function to validate a Discord webhook URL
function isValidDiscordWebhookUrl(url) {
  // Discord webhook URLs typically follow this pattern
  const pattern = /^https:\/\/discord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]+$/;
  
  if (!pattern.test(url)) {
    console.error('Invalid Discord webhook URL format. URL should match pattern: https://discord.com/api/webhooks/ID/TOKEN');
    return false;
  }
  
  return true;
}

// Function to create database schema
// Function to create database schema
async function createDatabaseSchema(connection) {
  console.log('Creating database schema...');
  
  const tables = [
    `CREATE TABLE IF NOT EXISTS clubs (
      club_id INT PRIMARY KEY AUTO_INCREMENT,
      club_name VARCHAR(255) NOT NULL
    )`,
    
    `CREATE TABLE IF NOT EXISTS tours (
      tour_id INT PRIMARY KEY,
      club_id INT NOT NULL,
      tour_name VARCHAR(255) NOT NULL,
      start_date DATE,
      end_date DATE,
      image_url VARCHAR(255),
      FOREIGN KEY (club_id) REFERENCES clubs(club_id)
    )`,
    
    `CREATE TABLE IF NOT EXISTS events (
      event_id INT PRIMARY KEY,
      tour_id INT NOT NULL,
      event_name VARCHAR(255) NOT NULL,
      venue VARCHAR(255),
      event_date DATE,
      image_url VARCHAR(255),
      FOREIGN KEY (tour_id) REFERENCES tours(tour_id)
    )`,
    
    `CREATE TABLE IF NOT EXISTS players (
      player_id VARCHAR(50) PRIMARY KEY,
      player_name VARCHAR(255) NOT NULL,
      country_code VARCHAR(10),
      avatar_url VARCHAR(255)
    )`,
    
    `CREATE TABLE IF NOT EXISTS leaderboards (
      leaderboard_id INT PRIMARY KEY AUTO_INCREMENT,
      event_id INT NOT NULL,
      UNIQUE KEY event_id_unique (event_id),
      FOREIGN KEY (event_id) REFERENCES events(event_id)
    )`,
    
    `CREATE TABLE IF NOT EXISTS player_standings (
      standing_id INT PRIMARY KEY AUTO_INCREMENT,
      leaderboard_id INT NOT NULL,
      player_id VARCHAR(50) NOT NULL,
      position INT NOT NULL,
      total_score VARCHAR(10),
      round1_score VARCHAR(10),
      scorecard_url VARCHAR(255),
      UNIQUE KEY leaderboard_player_unique (leaderboard_id, player_id),
      FOREIGN KEY (leaderboard_id) REFERENCES leaderboards(leaderboard_id),
      FOREIGN KEY (player_id) REFERENCES players(player_id)
    )`,
    
    `CREATE TABLE IF NOT EXISTS scorecards (
      scorecard_id INT PRIMARY KEY AUTO_INCREMENT,
      player_id VARCHAR(50) NOT NULL,
      event_id INT NOT NULL,
      round_number INT NOT NULL,
      total_score INT,
      out_score INT,
      in_score INT,
      total_putts INT,
      total_gir INT,
      UNIQUE KEY player_event_round_unique (player_id, event_id, round_number),
      FOREIGN KEY (player_id) REFERENCES players(player_id),
      FOREIGN KEY (event_id) REFERENCES events(event_id)
    )`,
    
    `CREATE TABLE IF NOT EXISTS scorecard_details (
      detail_id INT PRIMARY KEY AUTO_INCREMENT,
      scorecard_id INT NOT NULL,
      hole_number INT NOT NULL,
      par INT NOT NULL,
      score INT,
      putts INT,
      gir BOOLEAN,
      UNIQUE KEY scorecard_hole_unique (scorecard_id, hole_number),
      FOREIGN KEY (scorecard_id) REFERENCES scorecards(scorecard_id)
    )`,
    
    `CREATE TABLE IF NOT EXISTS course_records (
      record_id INT PRIMARY KEY AUTO_INCREMENT,
      venue VARCHAR(255) NOT NULL,
      total_score INT NOT NULL,
      player_id VARCHAR(50) NOT NULL,
      event_id INT NOT NULL,
      scorecard_id INT NOT NULL,
      record_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (player_id) REFERENCES players(player_id),
      FOREIGN KEY (event_id) REFERENCES events(event_id),
      FOREIGN KEY (scorecard_id) REFERENCES scorecards(scorecard_id),
      UNIQUE KEY venue_unique (venue)
    )`,

    `CREATE TABLE IF NOT EXISTS hole_in_ones (
      achievement_id INT PRIMARY KEY AUTO_INCREMENT,
      player_id VARCHAR(50) NOT NULL,
      event_id INT NOT NULL,
      scorecard_id INT NOT NULL,
      hole_number INT NOT NULL,
      par INT NOT NULL,
      achievement_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (player_id) REFERENCES players(player_id),
      FOREIGN KEY (event_id) REFERENCES events(event_id),
      FOREIGN KEY (scorecard_id) REFERENCES scorecards(scorecard_id),
      UNIQUE KEY player_event_hole_unique (player_id, event_id, hole_number)
    )`
  ];
  
  for (const tableQuery of tables) {
    await connection.query(tableQuery);
  }
  
  console.log('Database schema created successfully!');
}

// Function to store leaderboard data with uniqueness per event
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
        'INSERT INTO players (player_id, player_name, country_code, avatar_url) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE player_name = VALUES(player_name), country_code = VALUES(country_code), avatar_url = VALUES(avatar_url)',
        [player.id, player.name, player.countryCode, player.avatarUrl]
      );
      
      // Insert or update player standing
      try {
        await connection.query(
          'INSERT INTO player_standings (leaderboard_id, player_id, position, total_score, round1_score, scorecard_url) VALUES (?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE position = VALUES(position), total_score = VALUES(total_score), round1_score = VALUES(round1_score), scorecard_url = VALUES(scorecard_url)',
          [leaderboardId, player.id, validPosition, player.totalScore, player.round1Score, player.scorecardUrl]
        );
      } catch (err) {
        console.log(err)
      }
    }
    
    console.log(`Stored standings for ${dedupedPlayers.length} players in leaderboard ID ${leaderboardId}`);
  }
  
  console.log(`Processed ${Object.keys(leaderboardsByEvent).length} unique event leaderboards`);
}

// Function to store data in the database
async function storeData(connection, clubId, clubName, toursData, eventsData, leaderboardsData, scorecardsData) {
  try {
    console.log('Storing data in database...');
    
    // Start transaction
    // await connection.query('START TRANSACTION');
    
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
        'INSERT INTO events (event_id, tour_id, event_name, venue, event_date, image_url) VALUES (?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE tour_id = VALUES(tour_id), event_name = VALUES(event_name), venue = VALUES(venue), event_date = VALUES(event_date), image_url = VALUES(image_url)',
        [event.id, event.tourId, event.name, event.venue, event.parsedDate, event.imageUrl]
      );

      console.log(eventResult)

      if (eventResult.insertId) {
        console.log(`Inserted new event: ${event.name} (ID: ${event.id}). Sending Discord notification.`);
        await notifyNewEvent(
          event.name,
          event.venue,
          event.parsedDate,
          event.imageUrl
        );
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
    
    // Insert scorecard data - process each scorecard
    for (const scorecardData of scorecardsArray) {
      if (!scorecardData || !scorecardData.playerId || !scorecardData.eventId) {
        console.log('Skipping invalid scorecard data');
        continue;
      }
      
      try {
        // Get player info and event details first
        const [playerRows] = await connection.query(
          'SELECT player_name, avatar_url FROM players WHERE player_id = ?',
          [scorecardData.playerId]
        );
        
        const [eventRows] = await connection.query(
          'SELECT event_name, venue FROM events WHERE event_id = ?',
          [scorecardData.eventId]
        );
        
        const playerName = playerRows.length > 0 ? playerRows[0].player_name : 'Unknown Player';
        const playerAvatarUrl = playerRows.length > 0 ? playerRows[0].avatar_url : null;
        const eventName = eventRows.length > 0 ? eventRows[0].event_name : 'Unknown Event';
        const venue = eventRows.length > 0 ? eventRows[0].venue : 'Unknown Venue';
        
        // Insert or update the scorecard (using ON DUPLICATE KEY UPDATE to handle existing scorecards)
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
        
        // // Get the scorecard ID (either from insert or existing record)
        let scorecardId;
        if (scorecardResult.insertId) {
          // It was a new scorecard
          scorecardId = scorecardResult.insertId;
          console.log(`Inserted new scorecard ID ${scorecardId} for player ${playerName} (ID: ${scorecardData.playerId}) in event ${eventName}`);
          
          // Insert hole-by-hole details if we have them
          // if (scorecardData.holes && scorecardData.holes.length > 0) {
          //   for (const hole of scorecardData.holes) {
          //     await connection.query(
          //       'INSERT INTO scorecard_details (scorecard_id, hole_number, par, score, putts, gir) VALUES (?, ?, ?, ?, ?, ?)',
          //       [scorecardId, hole.number, hole.par, hole.score, hole.putts, hole.gir]
          //     );
          //   }
            
          //   console.log(`Inserted ${scorecardData.holes.length} hole details for scorecard ID ${scorecardId}`);
          // }
        } else {
          // It was an existing scorecard that was updated
          const [existingScorecardRows] = await connection.query(
            'SELECT scorecard_id FROM scorecards WHERE player_id = ? AND event_id = ? AND round_number = ?',
            [scorecardData.playerId, scorecardData.eventId, scorecardData.roundNumber]
          );
          
          if (existingScorecardRows.length > 0) {
            scorecardId = existingScorecardRows[0].scorecard_id;
            // console.log(`Updated existing scorecard ID ${scorecardId} for player ${playerName} (ID: ${scorecardData.playerId}) in event ${eventName}`);
            
          //   // Check if we need to update hole details
          //   if (scorecardData.holes && scorecardData.holes.length > 0) {
          //     // First check if hole details already exist
          //     const [existingHoleRows] = await connection.query(
          //       'SELECT COUNT(*) as count FROM scorecard_details WHERE scorecard_id = ?',
          //       [scorecardId]
          //     );
              
          //     const holeCount = existingHoleRows[0].count;
              
          //     if (holeCount === 0) {
          //       // Insert hole details if none exist
          //       for (const hole of scorecardData.holes) {
          //         await connection.query(
          //           'INSERT INTO scorecard_details (scorecard_id, hole_number, par, score, putts, gir) VALUES (?, ?, ?, ?, ?, ?)',
          //           [scorecardId, hole.number, hole.par, hole.score, hole.putts, hole.gir]
          //         );
          //       }
                
          //       console.log(`Inserted ${scorecardData.holes.length} hole details for existing scorecard ID ${scorecardId}`);
          //     } else {
          //       // Update existing hole details
          //       for (const hole of scorecardData.holes) {
          //         await connection.query(
          //           'UPDATE scorecard_details SET par = ?, score = ?, putts = ?, gir = ? WHERE scorecard_id = ? AND hole_number = ?',
          //           [hole.par, hole.score, hole.putts, hole.gir, scorecardId, hole.number]
          //         );
          //       }
                
          //       console.log(`Updated ${scorecardData.holes.length} hole details for existing scorecard ID ${scorecardId}`);
          //     }
          //   }
          // } else {
          //   console.error(`Could not find scorecard ID for player ${scorecardData.playerId} in event ${scorecardData.eventId}`);
          //   continue;
          }
        }

        // Compare with database to see if this is a new hole-in-one
        const holeInOneCheck = async () => {
          // Only check if we have valid holes data
          if (scorecardData.holes && scorecardData.holes.length > 0) {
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
        };
        
        // Execute hole-in-one check
        await holeInOneCheck();
        
        // Check if this is a new course record
        if (venue && scorecardData.totalScore) {
          const [currentRecordRows] = await connection.query(
            'SELECT cr.record_id, cr.total_score, p.player_name FROM course_records cr JOIN players p ON cr.player_id = p.player_id WHERE cr.venue = ?',
            [venue]
          );
          
          // Get the current score
          const currentScore = scorecardData.totalScore;
          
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
            
            if (currentScore < oldRecord) {
              isNewRecord = true;
              console.log(`New course record at ${venue}: ${playerName} with score ${currentScore} (previous: ${oldRecord} by ${oldRecordHolder})`);
            }
          }
          
          if (isNewRecord) {
            // Either insert new record or update existing one
            await connection.query(
              'INSERT INTO course_records (venue, total_score, player_id, event_id, scorecard_id) VALUES (?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE total_score = VALUES(total_score), player_id = VALUES(player_id), event_id = VALUES(event_id), scorecard_id = VALUES(scorecard_id), record_date = CURRENT_TIMESTAMP',
              [venue, currentScore, scorecardData.playerId, scorecardData.eventId, scorecardId]
            );
            
            // Send Discord notification about the new record
            await notifyCourseRecord(
              playerName,
              venue,
              `${oldRecord} by ${oldRecordHolder}`,
              currentScore,
              eventName,
              playerAvatarUrl
            );
          }
        }
      } catch (scorecardError) {
        console.error(`Error processing scorecard for player ${scorecardData.playerId} in event ${scorecardData.eventId}: ${scorecardError.message}`);
        // Continue with next scorecard even if this one fails
      }
    }
    
    // Commit transaction
    // await connection.query('COMMIT');
    console.log('Data stored successfully!');
  } catch (error) {
    // Rollback on error
    // await connection.query('ROLLBACK');
    console.error('Error storing data:', error);
    throw error;
  }
}

// Function to set up polling mechanism for comprehensive data collection
async function setupPolling(connection, pollingInterval = 30 * 60 * 1000) { // Default 30 minutes
  console.log(`Setting up polling mechanism with interval of ${pollingInterval/60000} minutes...`);
  
  // Helper function to add delay between API requests to avoid rate limiting
  const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
  
  // Function to execute polling cycle
  const pollForUpdates = async () => {
    try {
      console.log(`\n=== Starting comprehensive polling cycle at ${new Date().toLocaleString("en-US", { timeZone: "US/Eastern" })} ===`);
      
      // Define club ID from hardcoded value or configuration
      const clubId = 151; // Simulator Golf Tour club ID
      const clubName = 'Simulator Golf Tour';
      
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
        console.log(`[${tourIndex + 1}/${tours.length}] Processing tour: ${tour.name} (ID: ${tour.id})`);
        
        // Add a small delay between tour processing
        if (tourIndex > 0) await delay(1000);
        
        try {
          // Fetch and process events for this tour
          const events = await fetchAndProcessEvents(tour.id);
          
          if (events.length === 0) {
            console.log(`No events found for tour ${tour.name}, skipping to next tour.`);
            continue;
          }
          
          console.log(`Found ${events.length} events for tour ${tour.name}. Processing each event...`);
          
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
              const leaderboardData = await fetchAndProcessLeaderboard(event.id);
              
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

                console.log('existingEvent', existingEvent);
                
                if (existingEvent.length === 0) {
                  await connection.query(
                    'INSERT INTO events (event_id, tour_id, event_name, venue, event_date, image_url) VALUES (?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE tour_id = VALUES(tour_id), event_name = VALUES(event_name), venue = VALUES(venue), event_date = VALUES(event_date), image_url = VALUES(image_url)',
                    [event.id, event.tourId, event.name, event.venue, event.parsedDate, event.imageUrl]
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
              
              console.log(`Found ${leaderboardData.players.length} players for event ${event.name}. Processing each player...`);
              
              // Add event to all events
              allEvents.push(event);
              
              // Add leaderboard to all leaderboards
              allLeaderboards.push(leaderboardData);
              console.log(`leaderboardData ${leaderboardData}`)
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
                  const scorecardData = await fetchAndProcessScorecard(event.id, player.id);
                  
                  // Add scorecard to all scorecards
                  allScorecards.push(scorecardData);
                } catch (playerError) {
                  console.error(`Error processing scorecard for player ${player.id} in event ${event.id}: ${playerError.message}`);
                  // Continue with next player even if this one fails
                }
              }
            } catch (eventError) {
              console.error(`Error processing event ${event.id}: ${eventError.message}`);
              // Continue with next event even if this one fails
            }
          }
        } catch (tourError) {
          console.error(`Error processing tour ${tour.id}: ${tourError.message}`);
          // Continue with next tour even if this one fails
        }
      }
      
      // Store all collected data in database
      console.log(`Storing data: ${tours.length} tours, ${allEvents.length} events, ${allLeaderboards.length} leaderboards, ${allScorecards.length} scorecards`);
      
      await storeData(connection, clubId, clubName, tours, allEvents, allLeaderboards, allScorecards);
      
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

// Main function to set up and run the system
async function main() {
  try {
    console.log('Starting golf tournament data processing system...');
    
    // Create database connection
    const connection = await mysql.createConnection(dbConfig);
    
    // Create database schema
    await createDatabaseSchema(connection);
    
    // Example: Run a one-time processing
    // const clubId = 151; // Example club ID from the HAR file
    // const clubName = 'Simulator Golf Tour';
    
    // Fetch and process data
    // console.log('Fetching and processing initial data...');
    
    // // Process tours
    // const tours = await fetchAndProcessTours(clubId);
    
    // // Use the first active tour
    // const activeTourId = tours.length > 0 ? tours[0].id : 521; // Fallback to ID from HAR file
    
    // // Process events for this tour
    // const events = await fetchAndProcessEvents(activeTourId);
    
    // // Use the first active event
    // const activeEventId = events.length > 0 ? events[0].id : 23990; // Fallback to ID from HAR file
    
    // // Process leaderboard for this event
    // const leaderboardData = await fetchAndProcessLeaderboard(activeEventId);
    
    // // // Use the first player (typically the leader)
    // const topPlayerId = leaderboardData.players.length > 0 ? leaderboardData.players[0].id : 11061; // Fallback to ID from HAR file
    
    // // // Process scorecard for this player in this event
    // const scorecardData = await fetchAndProcessScorecard(activeEventId, topPlayerId);
    
    // Store all the data
    // await storeData(connection, clubId, clubName, tours, events, leaderboardData, scorecardData);
    
    // Set up polling for continuous monitoring
    const pollingInterval = 15 * 60 * 1000; // 15 minutes in milliseconds
    const pollingTimer = await setupPolling(connection, pollingInterval);
    
    console.log(`System is running and polling every ${pollingInterval/60000} minutes. Press Ctrl+C to stop.`);
    
    // Handle app termination
    process.on('SIGINT', async () => {
      console.log('\nShutting down...');
      clearInterval(pollingTimer);
      await connection.end();
      console.log('Database connection closed. Goodbye!');
      process.exit(0);
    });
    
  } catch (error) {
    console.error('Error in main function:', error);
    process.exit(1);
  }
}

// Execute the main function
main();
// testDiscordWebhook(DISCORD_WEBHOOK_URL)