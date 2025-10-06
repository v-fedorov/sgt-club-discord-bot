/**
 * API client for making requests to the Simulator Golf Tour API
 */
const fetch = require('node-fetch');

/**
 * Makes an API request with appropriate headers
 * @param {string} url - The URL to request
 * @returns {Promise<string>} - The HTML content from the response
 */
async function makeApiRequest(url) {
  // console.log(`Making API request to: ${url}`);
  
  try {
    // Common headers observed in the HAR files
    const headers = {
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7',
      'Accept-Language': 'en-US,en;q=0.9',
      'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36'
    };
    
    // Add a cache-busting parameter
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

// Export the function
module.exports = {
  makeApiRequest
};
