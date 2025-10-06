/**
 * Date utility functions
 */

/**
 * Parse date strings from the format "Mon DD, YYYY" to "YYYY-MM-DD"
 * @param {string} dateStr - The date string to parse (e.g., "Jan 15, 2023")
 * @returns {string|null} - The parsed date in YYYY-MM-DD format, or null if parsing fails
 */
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

module.exports = {
  parseDate
};
