/**
 * Helper utility functions
 */

/**
 * Safely parse an integer with a default value
 * @param {string|number} value - The value to parse
 * @param {number} defaultValue - Default value to return if parsing fails
 * @returns {number} - The parsed integer or default value
 */
function safeParseInt(value, defaultValue = 0) {
  const parsed = parseInt(value);
  return isNaN(parsed) ? defaultValue : parsed;
}

/**
 * Validates a numeric value and provides a default if invalid
 * @param {*} value - The value to validate
 * @param {number} defaultValue - Default value to return if validation fails
 * @returns {number} - The validated number or default value
 */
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

/**
 * Extract event ID from a leaderboard URL
 * @param {string} url - The URL to extract from
 * @returns {number|null} - The extracted event ID or null if not found
 */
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

/**
 * Extract player IDs and scorecard IDs from URLs
 * @param {string} url - The URL to extract from
 * @returns {Object} - Object containing eventId and playerId
 */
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

/**
 * Add a delay (promise-based timeout)
 * @param {number} ms - Milliseconds to delay
 * @returns {Promise<void>} - Promise that resolves after the delay
 */
function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

module.exports = {
  safeParseInt,
  validateNumeric,
  extractEventIdFromLeaderboardUrl,
  extractIdsFromScorecardUrl,
  delay
};
