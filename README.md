# Golf Tournament Data Scraper

A Node.js application that automatically collects golf tournament data from Simulator Golf Tour and stores it in a MySQL database. The system monitors tournaments, tracks player scores, and sends Discord notifications for achievements like hole-in-ones and course records.

## Features

- **Automatic Tournament Monitoring**: Checks for new events and updates every 5 minutes
- **Player Score Tracking**: Records detailed scorecards for all players
- **Discord Notifications**: Posts alerts for hole-in-ones and course records
- **Weekly Summaries**: Shares tournament standings automatically
- **Team Support**: Tracks both individual players and team compositions

## Prerequisites

Before you begin, ensure you have the following installed:

- **Node.js** (version 14 or newer) - [Download here](https://nodejs.org/)
- **MySQL database** (local installation or cloud service like PlanetScale)
- **Discord webhooks** (optional, for notifications)

## Installation

1. **Clone the repository**
   ```bash
   git clone <repository-url>
   cd golf-tournament-scraper
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Create configuration file**
   
   Create a file at `config/config.js`:

   ```javascript
   module.exports = {
     // Database connection settings
     dbConfig: {
       host: 'your-database-host.com',
       user: 'your-username',
       password: 'your-password',
       database: 'your-database-name'
     },

     // Discord notification URLs (optional)
     DISCORD_WEBHOOKS: {
       GENERAL: 'https://discord.com/api/webhooks/YOUR_WEBHOOK_URL',
       COURSE_RECORDS: 'https://discord.com/api/webhooks/YOUR_WEBHOOK_URL'
     },

     // Application settings
     APP_CONFIG: {
       DEFAULT_CLUB_ID: 158,  // Your club's ID number
       DEFAULT_CLUB_NAME: 'Your Club Name',
       POLLING_INTERVAL: 300000  // Check every 5 minutes (in milliseconds)
     },

     // API endpoints (don't modify)
     API_CONFIG: {
       BASE_URL: 'https://simulatorgolftour.com',
       TOURS_ENDPOINT: 'https://simulatorgolftour.com/sgt-api/club/{clubId}',
       EVENTS_ENDPOINT: 'https://simulatorgolftour.com/sgt-api/tour/{tourId}',
       TOURNAMENT_ENDPOINT: 'https://simulatorgolftour.com/tournament/{eventId}',
       LEADERBOARD_ENDPOINT: 'https://simulatorgolftour.com/sgt-api/leaderboard/{eventId}',
       SCORECARD_ENDPOINT: 'https://simulatorgolftour.com/scorecard/{eventId}/{playerId}'
     }
   };
   ```

   **Configuration Values:**
   - `host`: Your MySQL server address
   - `user`: Your database username
   - `password`: Your database password
   - `database`: Your database name
   - `DISCORD_WEBHOOKS`: Your Discord webhook URLs (optional)
   - `DEFAULT_CLUB_ID`: Your club's ID from Simulator Golf Tour
   - `POLLING_INTERVAL`: How often to check for updates (in milliseconds)

4. **Create main entry file**
   
   Create `index.js` in the root directory:

   ```javascript
   const { createConnection } = require('./database/connection');
   const { createDatabaseSchema } = require('./database/schema');
   const { setupPolling } = require('./services/polling');
   const { initializeSchedulers } = require('./services/scheduler');

   async function main() {
     try {
       // Connect to database
       const connection = await createConnection();
       
       // Create tables if they don't exist
       await createDatabaseSchema(connection);
       
       // Start monitoring tournaments
       await setupPolling(connection);
       
       // Set up weekly summaries
       initializeSchedulers(connection);
       
       console.log('System is running!');
     } catch (error) {
       console.error('Error starting system:', error);
     }
   }

   main();
   ```

## Usage

**Start the application:**
```bash
node index.js
```

**Expected output:**
```
Creating database connection...
Database connection established.
Creating database schema...
Setting up enhanced polling mechanism...
System is running!
```

**Stop the application:**
Press `Ctrl + C` in the terminal

## Running Continuously

### Option 1: PM2 (Recommended)
```bash
npm install -g pm2
pm2 start index.js --name "golf-scraper"
pm2 save
pm2 startup
```

### Option 2: Cloud Deployment
Deploy to services like:
- Heroku
- Railway
- DigitalOcean
- AWS

## Database Schema

The application automatically creates these tables:

- `clubs` - Golf club information
- `tours` - Tournament tours
- `events` - Individual events/tournaments
- `players` - Player information
- `leaderboards` - Event leaderboards
- `player_standings` - Player positions and scores
- `scorecards` - Round-by-round scores
- `scorecard_details` - Hole-by-hole details
- `course_records` - Course record tracking
- `hole_in_ones` - Hole-in-one achievements
- `team_members` - Team composition tracking

## Troubleshooting

**Database Connection Issues:**
- Verify credentials in `config/config.js`
- Ensure MySQL server is running
- Check firewall settings

**Module Not Found:**
```bash
npm install
```

**No Data Collecting:**
- Verify `DEFAULT_CLUB_ID` is correct
- Ensure tournaments exist for your club
- Check application logs for errors

**Discord Notifications Not Working:**
- Verify webhook URLs are correct
- Ensure webhooks haven't been deleted
- Check Discord server permissions

## Project Structure

```
.
├── api/
│   ├── client.js           # HTTP client
│   ├── enhanced-parse.js   # Enhanced data parsing
│   ├── parsing.js          # HTML parsing
│   └── standings.js        # Standings data
├── database/
│   ├── connection.js       # Database connection
│   ├── operations.js       # Database operations
│   └── schema.js           # Database schema
├── notifications/
│   └── discord.js          # Discord webhooks
├── services/
│   ├── polling.js          # Data collection service
│   └── scheduler.js        # Scheduled tasks
├── utils/
│   ├── date.js             # Date utilities
│   └── helpers.js          # Helper functions
├── config/
│   └── config.js           # Configuration (create this)
├── index.js                # Main entry point (create this)
└── package.json            # Dependencies
```

## Dependencies

- `node-fetch` - HTTP requests
- `cheerio` - HTML parsing
- `mysql2` - MySQL database driver

## License

[Your License Here]

## Contributing

[Your Contributing Guidelines Here]

## Support

For issues or questions:
1. Check the error messages in the terminal
2. Verify all configuration values
3. Ensure database connectivity
4. Confirm Node.js version (`node --version`)
