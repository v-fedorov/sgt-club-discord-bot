# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

A Node.js application that tracks golf tournament data from the Simulator Golf Tour (SGT) API, stores it in a database, and sends Discord webhook notifications for events like hole-in-ones, course records, and weekly standings.

## Commands

```bash
# Install dependencies
npm install

# Run in development mode (with hot reload via nodemon)
npm run dev

# Run in production mode
npm start
```

## Environment Variables

Required in `.env`:
- `DB_TYPE` - Database type: 'mysql' or 'sqlite'
- `DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` - MySQL connection (if using MySQL)
- `SQLITE_DB_PATH` - SQLite database path (if using SQLite, defaults to `./data/sgt.db`)
- `DEFAULT_CLUB_ID`, `DEFAULT_CLUB_NAME` - SGT club identifiers
- `DISCORD_GENERAL_HOOK`, `DISCORD_LEADERS_HOOK`, `DISCORD_TEST_HOOK` - Discord webhook URLs
- `DISCORD_BOT_TOKEN`, `DISCORD_GUILD_ID` - Discord bot configuration (optional)

## Architecture

### Entry Point
- `app.js` - Initializes database, sets up polling and schedulers, handles graceful shutdown

### Data Flow
1. **Polling Service** (`src/services/polling.js`) - Runs every 15 minutes (configurable), fetches data from SGT API
2. **API Layer** (`src/api/`) - Makes HTTP requests and parses HTML responses using Cheerio
3. **Database Layer** (`src/database/`) - Stores data with MySQL/SQLite abstraction
4. **Notifications** (`src/notifications/discord.js`) - Queues and sends Discord webhooks with rate limiting

### Key Modules

**API (`src/api/`)**
- `client.js` - HTTP client with browser-like headers and cache busting
- `parsing.js` - Core HTML parsing for tours, events, leaderboards, scorecards
- `enhanced-parse.js` - Extended parsing with team member extraction and additional statistics
- `standings.js` - Fetches and parses gross/net tour standings

**Database (`src/database/`)**
- `connection.js` - Database abstraction supporting MySQL and SQLite, converts MySQL queries to SQLite syntax automatically
- `schema.js` - Table definitions for both database types
- `operations.js` - CRUD operations with upsert patterns, handles hole-in-one and course record detection

**Services (`src/services/`)**
- `polling.js` - Main data collection loop processing tours → events → leaderboards → scorecards
- `scheduler.js` - Weekly standings summary (Mondays at 4 PM) and event winner notifications

### Database Schema
Key tables: `clubs`, `tours`, `events`, `players`, `leaderboards`, `player_standings`, `scorecards`, `scorecard_details`, `course_records`, `hole_in_ones`, `team_members`, `player_statistics`

Players can be individuals or teams (`is_team` flag). Team members are tracked in `team_members` linking team IDs to individual player IDs.

### Discord Webhook Queue
The `webhookQueue` in `discord.js` implements rate limiting with 2.5s delays between messages to avoid Discord rate limits.

## Data Sources

All data is scraped from `simulatorgolftour.com` endpoints:
- `/sgt-api/club/{clubId}/tours` - Tour listing
- `/sgt-api/tour/{tourId}/events` - Event listing
- `/sgt-api/leaderboard/{eventId}` - Leaderboard data
- `/sgt-api/scorecard/{eventId}/{playerId}/indv` - Individual scorecards
- `/sgt-api/scorecard/{eventId}/{playerId}/team` - Team scorecards
- `/tournament/{eventId}` - Tournament details (rounds, event type)