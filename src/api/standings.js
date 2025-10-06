/**
 * Functions for fetching and parsing standings data
 */
const cheerio = require('cheerio');
const { makeApiRequest } = require('./client');
const { API_CONFIG } = require('../../config/config');

/**
 * Fetch and parse gross standings for a tour
 * @param {number} tourId - Tour ID
 * @returns {Promise<Array>} - Array of standing objects
 */
async function fetchGrossStandings(tourId) {
  try {
    console.log(`Fetching gross standings for tour ID ${tourId}...`);
    
    // Add cache-buster parameter to avoid cached responses
    const cacheBuster = Date.now();
    const url = `${API_CONFIG.BASE_URL}/tour/${tourId}/gross?_=${cacheBuster}`;
    const htmlContent = await makeApiRequest(url);
    
    return parseStandingsHtml(htmlContent, 'gross');
  } catch (error) {
    console.error(`Error fetching gross standings for tour ${tourId}:`, error.message);
    return [];
  }
}

/**
 * Fetch and parse net standings for a tour
 * @param {number} tourId - Tour ID
 * @returns {Promise<Array>} - Array of standing objects
 */
async function fetchNetStandings(tourId) {
  try {
    console.log(`Fetching net standings for tour ID ${tourId}...`);
    
    // Add cache-buster parameter to avoid cached responses
    const cacheBuster = Date.now();
    const url = `${API_CONFIG.BASE_URL}/tour/${tourId}/net?_=${cacheBuster}`;
    const htmlContent = await makeApiRequest(url);
    
    return parseStandingsHtml(htmlContent, 'net');
  } catch (error) {
    console.error(`Error fetching net standings for tour ${tourId}:`, error.message);
    return [];
  }
}

async function fetchEventWinner(eventId, eventType) {
  try {
    console.log(`Fetching gross winner for event ID ${eventId}...`);
    
    // Add cache-buster parameter to avoid cached responses
    const cacheBuster = Date.now();
    const url = `${API_CONFIG.BASE_URL}/leaderboard/${eventId}/${eventType}?_=${cacheBuster}`;
    const htmlContent = await makeApiRequest(url);
    
    return parseEventWinnerHtml(htmlContent, eventType);
  } catch (error) {
    console.error(`Error fetching gross winner for event ${eventId}:`, error.message);
    return [];
  }
}

/**
 * Parse standings HTML content into structured data
 * @param {string} htmlContent - HTML content from standings API
 * @param {string} type - Type of standings (gross or net)
 * @returns {Array} - Array of standing objects
 */
function parseStandingsHtml(htmlContent, type) {
  const $ = cheerio.load(htmlContent);
  const standings = [];
  
  // Process each player row
  $('.player-row').each((index, element) => {
    const playerRow = $(element);
    
    // Extract position (sometimes has T for ties, e.g. "T11")
    const positionText = playerRow.find('.position').text().trim();
    const position = positionText.replace('T', '');
    
    // Extract player name
    // const playerName = playerRow.data('player-name').trim().replace(/\s/g, " & ");
    const playerName = playerRow.find('.player a').get().map(p => p.innerHTML).join (' & ')
    
    // Extract player details
    const countryFlag = playerRow.find('.player-flag').attr('class');
    let countryCode = null;
    if (countryFlag) {
      const countryMatch = countryFlag.match(/fi-(\w+)/);
      if (countryMatch && countryMatch[1]) {
        countryCode = countryMatch[1].toUpperCase();
      }
    }
    
    // Extract handicap (only in net standings)
    let handicap = null;
    if (type === 'net') {
      const handicapText = playerRow.find('.ps-1.text-sgt-light').text().trim();
      if (handicapText) {
        handicap = handicapText;
      }
    }
    
    // Extract other stats
    const eventsPlayed = parseInt(playerRow.find('td').eq(2).text().trim(), 10);
    const wins = parseInt(playerRow.find('td').eq(3).text().trim(), 10);
    const topFives = parseInt(playerRow.find('td').eq(4).text().trim(), 10);
    const topTens = parseInt(playerRow.find('td').eq(5).text().trim(), 10);
    const points = parseInt(playerRow.find('.points').text().trim(), 10);
    
    // Get avatar URL if available
    const avatarUrl = playerRow.find('img').data('lazyloadurl') || null;
    
    standings.push({
      position,
      playerName,
      countryCode,
      handicap,
      eventsPlayed,
      wins,
      topFives,
      topTens,
      points,
      avatarUrl
    });
  });
  
  return standings;
}

function parseEventWinnerHtml(htmlContent, type) {
  const $ = cheerio.load(htmlContent);
  const standings = [];
  
  // Process each player row
  $('.finished-card').each((index, element) => {
    if (index === 0) {
      const playerRow = $(element);
      
      // Extract position (sometimes has T for ties, e.g. "T11")
      const positionText = playerRow.find('.finished-only-position').text().trim();
      const position = positionText.replace('T', '');
      
      // Extract player name
      const playerName = playerRow.data('player-name').trim().replace(/\s/g, " & ");
      
      // Extract player details
      const countryFlag = playerRow.find('.player-flag').attr('class');
      let countryCode = null;
      if (countryFlag) {
        const countryMatch = countryFlag.match(/fi-(\w+)/);
        if (countryMatch && countryMatch[1]) {
          countryCode = countryMatch[1].toUpperCase();
        }
      }
      
      // Extract handicap (only in net standings)
      let handicap = null;
      if (type === 'net') {
        const handicapText = playerRow.find('.ps-1.text-sgt-light').text().trim();
        if (handicapText) {
          handicap = handicapText;
        }
      }
      
      // Extract other stats
      const score = parseInt(playerRow.find('td').eq(3).text().trim(), 10);
      const total = parseInt(playerRow.find('td').eq(6).text().trim(), 10);
      
      // Get avatar URL if available
      const avatarUrl = playerRow.find('img').data('lazyloadurl') || null;
      
      standings.push({
        position,
        playerName,
        countryCode,
        handicap,
        score,
        total,
        avatarUrl
      });
    }
  });
  
  return standings;
}

/**
 * Fetch both gross and net standings for a tour and return top players
 * @param {number} tourId - Tour ID
 * @param {string} tourName - Tour name (for reference)
 * @param {number} topCount - Number of top players to return (default: 10)
 * @returns {Promise<Object>} - Object containing top gross and net players
 */
async function fetchTopStandings(tourId, tourName, topCount = 10) {
  try {
    const grossStandings = await fetchGrossStandings(tourId);
    const netStandings = await fetchNetStandings(tourId);
    
    // Get top N players from each type
    const topGross = grossStandings.slice(0, topCount);
    const topNet = netStandings.slice(0, topCount);
    
    return {
      tourId,
      tourName,
      topGross,
      topNet
    };
  } catch (error) {
    console.error(`Error fetching top standings for tour ${tourId}:`, error.message);
    return {
      tourId,
      tourName,
      topGross: [],
      topNet: []
    };
  }
}

async function fetchEventWinners(eventId, eventName, topCount = 1) {
  try {
    const grossWinners = await fetchEventWinner(eventId, 'gross');
    const netWinners = await fetchEventWinner(eventId, 'net');
    
    // Get top N players from each type
    const topGross = grossWinners.slice(0, topCount);
    const topNet = netWinners.slice(0, topCount);
    
    return {
      eventId,
      eventName,
      topGross,
      topNet
    };
  } catch (error) {
    console.error(`Error fetching top standings for tour ${eventId}:`, error.message);
    return {
      eventId,
      eventName,
      topGross: [],
      topNet: []
    };
  }
}

module.exports = {
  fetchGrossStandings,
  fetchNetStandings,
  fetchTopStandings,
  fetchEventWinners
};
