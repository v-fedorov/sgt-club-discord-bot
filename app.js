/**
 * Main application entry point
 */
const { createConnection, closeConnection } = require('./src/database/connection');
const { createDatabaseSchema } = require('./src/database/schema');
const { setupPolling } = require('./src/services/polling');
const { initializeSchedulers } = require('./src/services/scheduler');
const { testDiscordWebhook } = require('./src/notifications/discord');
const { DISCORD_WEBHOOKS, APP_CONFIG } = require('./config/config');


let connection, pollingTimer, schedulers;
/**
 * Main function to set up and run the system
 */
async function main() {
  try {
    console.log('Starting golf tournament data processing system...');
    
    // Create database connection
    connection = await createConnection();
    
    // Create database schema
    await createDatabaseSchema(connection);
    
    // Test Discord webhooks
    // await testDiscordWebhook(DISCORD_WEBHOOKS.GENERAL);
    // await testDiscordWebhook(DISCORD_WEBHOOKS.COURSE_RECORDS);
    
    // Set up polling for continuous monitoring
    pollingTimer = await setupPolling(connection, APP_CONFIG.POLLING_INTERVAL);
    
    // Initialize schedulers
    schedulers = initializeSchedulers(connection);
    // await schedulers.weeklyStandingsScheduler.manualTrigger()
    // await schedulers.weeklyStandingsScheduler.manualTrigger2()
    
    console.log(`System is running and polling every ${APP_CONFIG.POLLING_INTERVAL/60000} minutes. Press Ctrl+C to stop.`);
    console.log('Weekly standings summary scheduled for Fridays at 12:00 PM.');
    
    // // Handle app termination
    // process.on('SIGINT', async () => {
    //   console.log('\nShutting down...');
      
    //   // Clear all timers
    //   clearInterval(pollingTimer);
    //   clearInterval(schedulers.weeklyStandingsScheduler.checkTimer);
      
    //   // Close database connection
    //   await connection.end();
    //   console.log('Database connection closed. Goodbye!');
    //   process.exit(0);
    // });
    
  } catch (error) {
    console.error('Error in main function:', error);
    process.exit(1);
  } finally {
    if (connection) {
      await closeConnection(connection);
    }
  }
}

// Handle graceful shutdown
process.on('SIGINT', async () => {
  console.log('Received SIGINT, closing database connection...');
  if (connection) {
    
    clearInterval(pollingTimer);
    clearInterval(schedulers.weeklyStandingsScheduler.checkTimer);
    
    await closeConnection(connection);
    console.log('Database connection closed. Goodbye!');
  }
  process.exit(0);
});

// Execute the main function
main();