/**
 * Application configuration
 */

require('dotenv').config();

// Add to your existing config
const DISCORD_BOT_CONFIG = {
  token: process.env.DISCORD_BOT_TOKEN,
  guildId: process.env.DISCORD_GUILD_ID,
  allowedChannels: ['analytics', 'bot-commands'],
  adminRoles: ['Admin', 'Moderator']
};

// Database type: 'mysql' or 'sqlite'
const DB_TYPE = process.env.DB_TYPE || 'sqlite';

// MySQL configuration
const dbConfig = {
  host: process.env.DB_HOST || 'localhost',
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'sgt',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  enableKeepAlive: true
};

// SQLite configuration
const sqliteConfig = {
  filename: process.env.SQLITE_DB_PATH || './data/sgt.db',
  // SQLite connection options
  verbose: process.env.NODE_ENV === 'development'
};

// Discord webhook configuration
const DISCORD_WEBHOOKS = {
  GENERAL: process.env.DISCORD_GENERAL_HOOK,
  COURSE_RECORDS: process.env.DISCORD_LEADERS_HOOK,
  TEST_WEBHOOK: process.env.DISCORD_TEST_HOOK
  // Add any additional webhooks here
};

// API Endpoints
const API_CONFIG = {
  BASE_URL: 'https://simulatorgolftour.com/sgt-api',
  TOURS_ENDPOINT: 'https://simulatorgolftour.com/sgt-api/club/{clubId}/tours',
  EVENTS_ENDPOINT: 'https://simulatorgolftour.com/sgt-api/tour/{tourId}/events',
  TOURNAMENT_ENDPOINT: 'https://simulatorgolftour.com/tournament/{eventId}',
  LEADERBOARD_ENDPOINT: 'https://simulatorgolftour.com/sgt-api/leaderboard/{eventId}',
  SCORECARD_ENDPOINT: 'https://simulatorgolftour.com/sgt-api/scorecard/{eventId}/{playerId}/indv',
  GROSS_STANDINGS_ENDPOINT: 'https://simulatorgolftour.com/sgt-api/tour/{tourId}/gross',
  NET_STANDINGS_ENDPOINT: 'https://simulatorgolftour.com/sgt-api/tour/{tourId}/net'
};

// Application settings
const APP_CONFIG = {
  // Default club ID for Simulator Golf Tour
  DEFAULT_CLUB_ID: process.env.DEFAULT_CLUB_ID,
  DEFAULT_CLUB_NAME: process.env.DEFAULT_CLUB_NAME,
  
  // Polling interval in milliseconds (default: 15 minutes)
  POLLING_INTERVAL: 15 * 60 * 1000,
  
  // API request delay to avoid rate limiting
  API_REQUEST_DELAY: 500
};

module.exports = {
  DB_TYPE,
  dbConfig,
  sqliteConfig,
  DISCORD_WEBHOOKS,
  API_CONFIG,
  APP_CONFIG,
  DISCORD_BOT_CONFIG
}