/**
 * Enhanced parsing module for better data extraction
 * This module should be placed at: src/api/parsing-enhanced.js
 */

const cheerio = require('cheerio');
const { makeApiRequest } = require('./client');
const { validateNumeric, safeParseInt } = require('../utils/helpers');
const { APP_CONFIG, API_CONFIG } = require('../../config/config');

/**
 * Parse team name and extract individual member names
 * @param {string} teamName - Concatenated team name (e.g., "Player1 & Player2 & Player3")
 * @returns {Array} Array of individual player names
 */
function parseTeamMembers(teamName) {
  // Handle various separators that might be used
  const separators = [' & ', ' and ', ', ', ' / '];
  let members = [teamName];
  
  for (const separator of separators) {
    if (teamName.includes(separator)) {
      members = teamName.split(separator).map(name => name.trim());
      break;
    }
  }
  
  return members.filter(name => name.length > 0);
}


async function parseRounds($, element, isFinished) {
  const players = [];
  const teamMemberships = [];
  const playerElement = $(element);
    
  try {
    // Extract basic player info
    const playerNameRaw = playerElement.data('player-name')?.trim() || '';
    const playerName = playerNameRaw?.replace(/\s+/g, ' & '); // Normalize team separator
    const positionText = isFinished ? playerElement.find('.live-position').text().trim() : 'TBA';
    const position = isFinished ? parseInt(positionText?.replace('T', ''), 10) || 999 : 999;

    // Extract scorecard link and player data
    const scorecardLink = playerElement.find('a[href^="/scorecard/"]').attr('href');
    let playerId = null;
    let isTeam = false;
    let countryCode = null;
    let avatarUrl = null;

    // Fetch detailed player info from scorecard if available
    if (scorecardLink) {
      try {
        const scorecardHtml = await makeApiRequest(`https://simulatorgolftour.com${scorecardLink}`);
        const $scorecard = cheerio.load(scorecardHtml);
        const scorecardData = $scorecard('#scorecard-container').first().data();
        if (scorecardData) {
          playerId = scorecardData.pid?.toString() || null;
          isTeam = scorecardData.isTeam === 'team';
        }
      } catch (error) {
        console.error(`Error fetching scorecard data for ${playerName}: ${error.message}`);
        // Try to extract player ID from URL as fallback
        const urlMatch = scorecardLink.match(/\/scorecard\/\d+\/(\w+)/);
        if (urlMatch) {
          playerId = urlMatch[1];
        }
      }
    }

    // Extract country code from flag
    const flagClass = playerElement.find('.flag-icon').attr('class') || 
                     playerElement.find('[class*="flag-icon-"]').attr('class') || '';
    const countryMatch = flagClass.match(/flag-icon-(\w+)/);
    if (countryMatch) {
      countryCode = countryMatch[1];
    }

    // Extract avatar URL
    avatarUrl = playerElement.find('img.player-avatar').attr('src') || 
                playerElement.find('img').data('lazyloadurl') ||
                playerElement.find('img').attr('data-src');

    // Extract all available scores
    const hasTrophy = playerElement.html().includes('fa-trophy');
    const round1Score = playerElement.find('td.round').eq((hasTrophy ? 1 : 0)).contents().first().text().trim() || '';
    const round2Score = playerElement.find('td.round').eq((hasTrophy ? 2 : 1)).contents().first().text().trim() || '';
    const round3Score = playerElement.find('td.round').eq((hasTrophy ? 3 : 2)).contents().first().text().trim() || '';
    const round4Score = playerElement.find('td.round').eq((hasTrophy ? 4 : 3)).contents().first().text().trim() || '';
    const totalScore = playerElement.find('td.total').contents().first().text().trim() || '';
    const todayScore = playerElement.find('td.today').contents().first().text().trim() || '';
    const thru = playerElement.find('td.thru').contents().first().text().trim() || '';
    
    // Extract prize money and points if available
    let prizeMoney = null;
    let pointsEarned = null;
    
    // const prizeElement = playerElement.find('td.prize-money');
    // if (prizeElement.length > 0) {
    //   const prizeText = prizeElement.text().trim();
    //   prizeMoney = parseFloat(prizeText.replace(/[$,]/g, '')) || null;
    // }
    
    const pointsElement = playerElement.find('td.points');
    if (pointsElement.length > 0) {
      pointsEarned = parseInt(pointsElement.text().trim(), 10) || null;
    }

    const playerData = {
      id: playerId,
      name: playerName,
      position,
      countryCode,
      avatarUrl,
      isTeam,
      totalScore,
      round1Score,
      round2Score,
      round3Score,
      round4Score,
      todayScore,
      thru,
      prizeMoney,
      pointsEarned,
      scorecardUrl: scorecardLink,
      completed: isFinished
    };

    players.push(playerData);

    // If it's a team, parse team members
    if (isTeam && playerId) {
      const members = parseTeamMembers(playerName);
      console.log(`Parsed team "${playerName}" into ${members.length} members: ${members.join(', ')}`);
      
      for (const memberName of members) {
        teamMemberships.push({
          teamId: playerId,
          memberName: memberName.trim()
        });
      }
    }

    return {
      players,
      teamMemberships
    }
  } catch (error) {
    console.error(`Error parsing player row: ${error.message}`);
  }
}

/**
 * Enhanced leaderboard parsing with team member extraction
 * @param {string} htmlContent - HTML content of the leaderboard
 * @param {number} eventId - Event ID
 * @returns {Object} Parsed leaderboard data with team memberships
 */
async function parseLeaderboardEnhanced(htmlContent, eventId) {
  const $ = cheerio.load(htmlContent);
  let players = [];
  let teamMemberships = [];
  
  // Extract event details for validation
  const eventDetailsElement = $('#event-details');
  let confirmedEventId = eventId;
  
  if (eventDetailsElement.length > 0) {
    const extractedId = eventDetailsElement.data('event-id');
    if (extractedId && extractedId !== eventId) {
      console.warn(`Warning: Event ID mismatch - requested ${eventId}, found ${extractedId}`);
      confirmedEventId = extractedId;
    }
  }

  // Process finished rounds
  const finishedRounds = $('tr.finished-card').get();
  console.log(`Found ${finishedRounds.length} finished players in leaderboard`);
  
  for (const element of finishedRounds) {
    const results = await parseRounds($, element, true)
    players = [...players, ...results.players];
    teamMemberships = [...teamMemberships, ...results.teamMemberships];
    console.log(players)
  }

  const inProgressRounds = $('tr.in-progress-card').get();
  console.log(`Found ${inProgressRounds.length} finished players in leaderboard`);
  for (const element of inProgressRounds) {
    const results = await parseRounds($, element, false)
    players = [...players, ...results.players];
  }

  console.log(`Parsed ${players.length} players total (${players.filter(p => p.isTeam).length} teams, ${players.filter(p => !p.isTeam).length} individuals)`);

  return {
    eventId: confirmedEventId,
    players,
    teamMemberships
  };
}

/**
 * Enhanced scorecard parsing with additional statistics
 * @param {string} htmlContent - HTML content of the scorecard
 * @param {number} eventId - Event ID
 * @param {string} playerId - Player ID
 * @param {boolean} isTeam - Whether this is a team scorecard
 * @returns {Array} Array of enhanced round data
 */
async function parseEnhancedScorecard(htmlContent, eventId, playerId, isTeam, completed) {
  const $ = cheerio.load(htmlContent);
  const rounds = [];

  const statsUrl = API_CONFIG.SCORECARD_ENDPOINT.replace('{eventId}', eventId).replace('{playerId}', playerId) + `/stats`;                
  const statsHtml = await makeApiRequest(statsUrl);
  const $stats = cheerio.load(statsHtml);
  const statsTable = $stats('.stats-table');
  
  $('.card-container').each((index, element) => {
    const roundElement = $(element);
    const roundTitle = roundElement.find('.text-center.text-lg-start.text-sgt-white.mb-0').text().trim();
    const roundNumber = parseInt(roundTitle.match(/\d+/)?.[0] || '1', 10);
    
    // Extract detailed round statistics
    const outScore = safeParseInt(roundElement.find('.score-row').eq(0).find('td.highlight').eq(0).text().trim());
    const inScore = safeParseInt(roundElement.find('.score-row').eq(0).find('td.highlight').eq(1).text().trim());
    
    let totalScore = 0;
    if (isTeam) {
      const teamGrossRow = roundElement.find("tr.score-row").filter(function() {
        return $(this).find("td.text-uppercase").text() === "TEAM" && 
               $(this).find("td").eq(1).text() === "GROSS";
      });
      if (teamGrossRow.length > 0) {
        totalScore = safeParseInt(teamGrossRow.find('td.highlight').eq(2).text().trim());
      } else {
        const teamGrossRow2 = roundElement.find("tr.score-row").filter(function() {
          return $(this).find("td:first").text() === "GROSS"
        }).find("td.text-center.highlight:last").text().trim()
        totalScore = safeParseInt(teamGrossRow2);
      }
    } else {
      const scoreRow = roundElement.find('.score-row').eq(0).find('td.highlight');
      const totalScoreColumns = scoreRow.length;
      totalScore = safeParseInt(scoreRow.eq(totalScoreColumns === 1 ? 0 : 2).text().trim());
    }

    // Extract hole-by-hole details
    const holes = [];
    const holeElements = roundElement.find('.score-row').eq(0).find('.hole-score');
    const parRow = roundElement.find('.par-row');
    const puttsRow = roundElement.find('.putts-row');
    const girRow = roundElement.find('.gir-row');
    const firRow = roundElement.find('.fir-row'); // If available
    const totalHoles = roundElement.find('.hole-row td.text-center').filter(function() {
      return $(this).text() !== 'TOTAL'
    }).length
    const fairwaysPossible = roundElement.find('.fir-row').find('td.miss').length + roundElement.find('.fir-row').find('td.hit').length
    
    for (let i = 0; i < holeElements.length && i < totalHoles; i++) {
      const holeNumber = i + 1;
      const increment = holeNumber > 9 ? 2 : 1;
      const score = safeParseInt($(holeElements[i]).text().trim());
      const par = safeParseInt(parRow.find('td').eq(i + increment).text().trim());
      const putts = safeParseInt(puttsRow.find('td').eq(i + increment).text().trim());
      
      // GIR can be represented in various ways
      const girText = girRow.find('td').eq(i + increment).html()?.trim();
      const gir = girText?.includes('fa-check');
      
      // Fairway hit (if available)
      const firText = firRow.find('td').eq(i + increment).html()?.trim();
      const fir = firText?.includes('fa-check');
      
      holes.push({
        holeNumber,
        par,
        score,
        putts,
        gir,
        fairwayHit: fir
      });
    }

    let fairwaysHit = 0, sandSaves = 0, sandAttempts = 0, longestDrive = 0;
    let drivingAccuracy = null, scramblingPercentage = null;

    if (!isTeam) {
      // Extract additional statistics if available
      const fairwaysRow = statsTable.find('tr').filter(function() {
        return $(this).find('td.text-start').text().toLowerCase().includes('fairway');
      });
      if (fairwaysRow.length > 0) {
        fairwaysHit = parseInt(fairwaysRow.eq(0).find('td').eq(1).find('div').eq(1).text().trim()) || 0
      }

      const longestDriveRow = statsTable.find('tr').filter(function() {
        return $(this).find('td.text-start').text().toLowerCase().includes('longest drive');
      });
      if (longestDriveRow.length > 0) {
        longestDrive = parseInt(longestDriveRow.eq(0).find('td').eq(1).find('div').eq(1).text().trim()) || 0
      }
      
      // Extract sand saves if available
      const sandRow = statsTable.find('tr').filter(function() {
        return $(this).find('td.text-start').text().toLowerCase().includes('sand');
      });
      if (sandRow.length > 0) {
        sandSaves = parseInt(sandRow.eq(0).find('td').eq(1).find('div').eq(1).text().trim()) || 0
        sandAttempts = parseInt(sandRow.eq(1).find('td').eq(1).find('div').eq(1).text().trim()) || 0
      }
      
      // Calculate additional metrics
      const drivingAccuracy = fairwaysPossible > 0 ? 
        Math.round((fairwaysHit / fairwaysPossible) * 10000) / 100 : null;
      const scramblingPercentage = sandAttempts > 0 ? 
        Math.round((sandSaves / sandAttempts) * 10000) / 100 : null;
    }

    const totalPutts = safeParseInt(roundElement.find('.putts-row td.highlight').eq(2).text().trim());
    const totalGir = safeParseInt(roundElement.find('.gir-row td.highlight').eq(2).text().trim());
    
    // Only add round if it has valid data
    if (totalScore > 0 || holes.some(h => h.score > 0)) {
      rounds.push({
        playerId,
        eventId,
        roundNumber,
        totalScore,
        outScore,
        inScore,
        totalPutts,
        totalGir,
        fairwaysHit,
        fairwaysPossible,
        sandSaves,
        sandAttempts,
        longestDrive,
        drivingAccuracy,
        scramblingPercentage,
        holes,
        completed
      });
    }
  });
  
  return rounds;
}

module.exports = {
  parseTeamMembers,
  parseLeaderboardEnhanced,
  parseEnhancedScorecard
};