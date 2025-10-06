/**
 * Scheduler service for periodic tasks
 */
const { APP_CONFIG } = require('../../config/config');
const { fetchAndProcessTours, fetchAndProcessEvents } = require('../api/parsing');
const { fetchTopStandings, fetchEventWinners } = require('../api/standings');
const { notifyWeeklyStandings, notifyEventWinners } = require('../notifications/discord');

/**
 * Set up a scheduler for the weekly standings summary
 * @param {Object} connection - Database connection (for retrieving tour data)
 * @returns {Object} - Timer object(s)
 */
function setupWeeklyStandingsSummary(connection) {
  console.log('Setting up weekly standings summary scheduler...');
  
  // Function to check if it's time to run the summary (Friday at noon)
  const isScheduledTime = () => {
    const now = new Date();
    return now.getDay() === 1 && now.getHours() === 16 && now.getMinutes() === 0;
  };
  
  // Function to fetch all active tours from the database
  const fetchActiveTours = async () => {
    try {
      const [rows] = await connection.query(
        'SELECT tour_id, tour_name FROM tours WHERE end_date >= CURDATE() AND tour_name NOT LIKE "%Exhibition%"'
      );
      return rows;
    } catch (error) {
      console.error('Error fetching active tours:', error);
      return [];
    }
  };

  const fetchRecentEvents = async () => {
    try {
      const [rows] = await connection.query(
        `SELECT event_id, event_name, tour_id FROM sgt.events WHERE event_date BETWEEN DATE_SUB(curdate(), INTERVAL 1 DAY) AND DATE_ADD(curdate(), INTERVAL 1 DAY) AND tour_id NOT IN (1240, 1250, 521)`
      );
      return rows;
    } catch (error) {
      console.error('Error fetching recent events:', error);
      return [];
    }
  };
  
  // Function to run the weekly standings summary
  const runWeeklyStandingsSummary = async () => {
    try {
      console.log('Running weekly standings summary...');
      
      // Fetch active tours
      const activeTours = await fetchActiveTours();
      // const activeTours = [{tour_id: 445, tour_name: 'DGC Winter 2025 Inaugural Tour'}]
      
      if (activeTours.length === 0) {
        console.log('No active tours found, skipping weekly standings summary.');
        return;
      }
      
      console.log(`Found ${activeTours.length} active tours to process.`);
      
      // Fetch standings for each tour
      const toursStandings = [];
      
      for (const tour of activeTours) {
        const tourStandings = await fetchTopStandings(tour.tour_id, tour.tour_name);
        toursStandings.push(tourStandings);
      }
      
      // Send the weekly standings summary
      await notifyWeeklyStandings(toursStandings);
    } catch (error) {
      console.error('Error running weekly standings summary:', error);
    }
  };

  const runWeeklyEventWinners = async () => {
    try {
      console.log('Running weekly standings summary...');
      
      // Fetch active tours
      const recentEvents = await fetchRecentEvents();
      // const activeTours = [{tour_id: 445, tour_name: 'DGC Winter 2025 Inaugural Tour'}]
      
      if (recentEvents.length === 0) {
        console.log('No recent events found, skipping event winner summary.');
        return;
      }
      
      console.log(`Found ${recentEvents.length} recent events to process.`);
      
      // Fetch standings for each tour
      const eventWinners = [];
      
      for (const event of recentEvents) {
        const eventWinner = await fetchEventWinners(event.event_id, event.event_name);
        eventWinners.push(eventWinner);
      }

      console.log(JSON.stringify(eventWinners))
      
      // Send the weekly standings summary
      await notifyEventWinners(eventWinners);
    } catch (error) {
      console.error('Error running weekly standings summary:', error);
    }
  };
  
  // Check every minute if it's time to run
  const checkTimer = setInterval(() => {
    if (isScheduledTime()) {
      runWeeklyStandingsSummary();
      runWeeklyEventWinners();
    }
  }, 60000); // Check every minute
  
  // Function to manually trigger the summary (for testing)
  const manualTrigger = async () => {
    await runWeeklyStandingsSummary();
  };

  const manualTrigger2 = async () => {
    await runWeeklyEventWinners();
  };
  
  // Allow manual triggering if needed
  return {
    checkTimer,
    manualTrigger,
    manualTrigger2
  };
}

/**
 * Initialize all schedulers
 * @param {Object} connection - Database connection
 * @returns {Object} - All scheduler objects
 */
function initializeSchedulers(connection) {
  const weeklyStandingsScheduler = setupWeeklyStandingsSummary(connection);
  
  return {
    weeklyStandingsScheduler
  };
}

module.exports = {
  initializeSchedulers
};
