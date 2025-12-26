/**
 * Database schema creation - supports MySQL and SQLite
 */
const { DB_TYPE } = require('./connection');

/**
 * Get SQLite-compatible table definitions
 */
function getSQLiteTables() {
  return [
    `CREATE TABLE IF NOT EXISTS clubs (
      club_id INTEGER PRIMARY KEY AUTOINCREMENT,
      club_name TEXT NOT NULL
    )`,

    `CREATE TABLE IF NOT EXISTS tours (
      tour_id INTEGER PRIMARY KEY,
      club_id INTEGER NOT NULL,
      tour_name TEXT NOT NULL,
      start_date TEXT,
      end_date TEXT,
      image_url TEXT,
      FOREIGN KEY (club_id) REFERENCES clubs(club_id)
    )`,

    `CREATE TABLE IF NOT EXISTS events (
      event_id INTEGER PRIMARY KEY,
      tour_id INTEGER NOT NULL,
      event_name TEXT NOT NULL,
      venue TEXT,
      rounds INTEGER,
      type TEXT,
      event_date TEXT,
      image_url TEXT,
      entry_count INTEGER DEFAULT 0,
      prize_pool REAL,
      status TEXT DEFAULT 'scheduled',
      weather_conditions TEXT,
      course_conditions TEXT,
      FOREIGN KEY (tour_id) REFERENCES tours(tour_id)
    )`,

    `CREATE TABLE IF NOT EXISTS players (
      player_id TEXT PRIMARY KEY,
      player_name TEXT NOT NULL,
      country_code TEXT,
      avatar_url TEXT,
      is_team INTEGER NOT NULL DEFAULT 0
    )`,

    `CREATE TABLE IF NOT EXISTS leaderboards (
      leaderboard_id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id INTEGER NOT NULL UNIQUE,
      FOREIGN KEY (event_id) REFERENCES events(event_id)
    )`,

    `CREATE TABLE IF NOT EXISTS player_standings (
      standing_id INTEGER PRIMARY KEY AUTOINCREMENT,
      leaderboard_id INTEGER NOT NULL,
      player_id TEXT NOT NULL,
      position INTEGER NOT NULL,
      total_score TEXT,
      round1_score TEXT,
      scorecard_url TEXT,
      round2_score TEXT,
      round3_score TEXT,
      round4_score TEXT,
      today_score TEXT,
      thru TEXT,
      prize_money REAL,
      points_earned INTEGER,
      UNIQUE(leaderboard_id, player_id),
      FOREIGN KEY (leaderboard_id) REFERENCES leaderboards(leaderboard_id),
      FOREIGN KEY (player_id) REFERENCES players(player_id)
    )`,

    `CREATE TABLE IF NOT EXISTS scorecards (
      scorecard_id INTEGER PRIMARY KEY AUTOINCREMENT,
      player_id TEXT NOT NULL,
      event_id INTEGER NOT NULL,
      round_number INTEGER NOT NULL,
      total_score_gross INTEGER,
      total_score_net INTEGER,
      out_score INTEGER,
      in_score INTEGER,
      total_putts INTEGER,
      total_gir INTEGER,
      fairways_hit INTEGER,
      fairways_possible INTEGER,
      sand_saves INTEGER,
      sand_attempts INTEGER,
      penalties INTEGER,
      longest_drive REAL,
      driving_accuracy REAL,
      scrambling_percentage REAL,
      completed INTEGER DEFAULT 0,
      UNIQUE(player_id, event_id, round_number),
      FOREIGN KEY (player_id) REFERENCES players(player_id),
      FOREIGN KEY (event_id) REFERENCES events(event_id)
    )`,

    `CREATE TABLE IF NOT EXISTS scorecard_details (
      detail_id INTEGER PRIMARY KEY AUTOINCREMENT,
      scorecard_id INTEGER NOT NULL,
      hole_number INTEGER NOT NULL,
      par INTEGER NOT NULL,
      gross_score INTEGER,
      net_score INTEGER,
      putts INTEGER,
      gir INTEGER,
      fairway_hit INTEGER,
      sand_saves INTEGER,
      penalties INTEGER,
      distance_to_pin REAL,
      UNIQUE(scorecard_id, hole_number),
      FOREIGN KEY (scorecard_id) REFERENCES scorecards(scorecard_id)
    )`,

    `CREATE TABLE IF NOT EXISTS course_records (
      record_id INTEGER PRIMARY KEY AUTOINCREMENT,
      venue TEXT NOT NULL UNIQUE,
      total_score_gross INTEGER NOT NULL,
      total_score_net INTEGER,
      player_id TEXT NOT NULL,
      event_id INTEGER NOT NULL,
      scorecard_id INTEGER,
      record_date TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (player_id) REFERENCES players(player_id),
      FOREIGN KEY (event_id) REFERENCES events(event_id),
      FOREIGN KEY (scorecard_id) REFERENCES scorecards(scorecard_id)
    )`,

    `CREATE TABLE IF NOT EXISTS hole_in_ones (
      achievement_id INTEGER PRIMARY KEY AUTOINCREMENT,
      player_id TEXT NOT NULL,
      event_id INTEGER NOT NULL,
      scorecard_id INTEGER NOT NULL,
      hole_number INTEGER NOT NULL,
      par INTEGER NOT NULL,
      achievement_date TEXT DEFAULT (datetime('now')),
      UNIQUE(player_id, event_id, hole_number),
      FOREIGN KEY (player_id) REFERENCES players(player_id),
      FOREIGN KEY (event_id) REFERENCES events(event_id),
      FOREIGN KEY (scorecard_id) REFERENCES scorecards(scorecard_id)
    )`,

    `CREATE TABLE IF NOT EXISTS team_members (
      team_member_id INTEGER PRIMARY KEY AUTOINCREMENT,
      team_id TEXT NOT NULL,
      player_id TEXT NOT NULL,
      join_date TEXT DEFAULT (datetime('now')),
      leave_date TEXT,
      is_active INTEGER DEFAULT 1,
      UNIQUE(team_id, player_id, is_active),
      FOREIGN KEY (team_id) REFERENCES players(player_id),
      FOREIGN KEY (player_id) REFERENCES players(player_id)
    )`,

    `CREATE TABLE IF NOT EXISTS player_statistics (
      stat_id INTEGER PRIMARY KEY AUTOINCREMENT,
      player_id TEXT NOT NULL,
      tour_id INTEGER NOT NULL,
      stat_date TEXT NOT NULL,
      events_played INTEGER DEFAULT 0,
      wins INTEGER DEFAULT 0,
      top_5 INTEGER DEFAULT 0,
      top_10 INTEGER DEFAULT 0,
      total_points INTEGER DEFAULT 0,
      average_score REAL,
      average_position REAL,
      best_finish INTEGER,
      worst_finish INTEGER,
      prize_money REAL,
      created_at TEXT DEFAULT (datetime('now')),
      UNIQUE(player_id, tour_id, stat_date),
      FOREIGN KEY (player_id) REFERENCES players(player_id),
      FOREIGN KEY (tour_id) REFERENCES tours(tour_id)
    )`,

    `CREATE TABLE IF NOT EXISTS event_statistics (
      stat_id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id INTEGER NOT NULL,
      stat_type TEXT NOT NULL CHECK(stat_type IN ('average_score','eagles','birdies','pars','bogeys','double_bogeys','other')),
      stat_value REAL,
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (event_id) REFERENCES events(event_id)
    )`,

    `CREATE TABLE IF NOT EXISTS notifications_sent (
      notification_id INTEGER PRIMARY KEY AUTOINCREMENT,
      notification_type TEXT NOT NULL CHECK(notification_type IN ('new_event','course_record','hole_in_one','weekly_standings','event_winner')),
      reference_id INTEGER NOT NULL,
      reference_type TEXT NOT NULL CHECK(reference_type IN ('event','record','achievement','tour')),
      sent_at TEXT DEFAULT (datetime('now')),
      webhook_url TEXT,
      response_status INTEGER
    )`
  ];
}

/**
 * Get MySQL-compatible table definitions
 */
function getMySQLTables() {
  return [
    `CREATE TABLE IF NOT EXISTS clubs (
      club_id INT NOT NULL AUTO_INCREMENT,
      club_name VARCHAR(255) NOT NULL,
      PRIMARY KEY (club_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`,

    `CREATE TABLE IF NOT EXISTS tours (
      tour_id INT NOT NULL,
      club_id INT NOT NULL,
      tour_name VARCHAR(255) NOT NULL,
      start_date DATE,
      end_date DATE,
      image_url VARCHAR(255),
      PRIMARY KEY (tour_id),
      KEY club_id (club_id),
      CONSTRAINT tours_ibfk_1 FOREIGN KEY (club_id) REFERENCES clubs(club_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`,

    `CREATE TABLE IF NOT EXISTS events (
      event_id INT NOT NULL,
      tour_id INT NOT NULL,
      event_name VARCHAR(255) NOT NULL,
      venue VARCHAR(255),
      rounds INT,
      type VARCHAR(45),
      event_date DATE,
      image_url VARCHAR(255),
      entry_count INT DEFAULT 0,
      prize_pool DECIMAL(10,2),
      status VARCHAR(20) DEFAULT 'scheduled',
      weather_conditions VARCHAR(255),
      course_conditions VARCHAR(255),
      PRIMARY KEY (event_id),
      KEY tour_id (tour_id),
      CONSTRAINT events_ibfk_1 FOREIGN KEY (tour_id) REFERENCES tours(tour_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`,

    `CREATE TABLE IF NOT EXISTS players (
      player_id VARCHAR(50) NOT NULL,
      player_name VARCHAR(255) NOT NULL,
      country_code VARCHAR(10),
      avatar_url VARCHAR(255),
      is_team TINYINT UNSIGNED NOT NULL DEFAULT 0,
      PRIMARY KEY (player_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`,

    `CREATE TABLE IF NOT EXISTS leaderboards (
      leaderboard_id INT NOT NULL AUTO_INCREMENT,
      event_id INT NOT NULL,
      PRIMARY KEY (leaderboard_id),
      UNIQUE KEY event_id_unique (event_id),
      CONSTRAINT leaderboards_ibfk_1 FOREIGN KEY (event_id) REFERENCES events(event_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`,

    `CREATE TABLE IF NOT EXISTS player_standings (
      standing_id INT NOT NULL AUTO_INCREMENT,
      leaderboard_id INT NOT NULL,
      player_id VARCHAR(50) NOT NULL,
      position INT NOT NULL,
      total_score VARCHAR(10),
      round1_score VARCHAR(10),
      scorecard_url VARCHAR(255),
      round2_score VARCHAR(10),
      round3_score VARCHAR(10),
      round4_score VARCHAR(10),
      today_score VARCHAR(10),
      thru VARCHAR(10),
      prize_money DECIMAL(10,2),
      points_earned INT,
      PRIMARY KEY (standing_id),
      UNIQUE KEY leaderboard_player_unique (leaderboard_id, player_id),
      KEY player_id (player_id),
      CONSTRAINT player_standings_ibfk_1 FOREIGN KEY (leaderboard_id) REFERENCES leaderboards(leaderboard_id),
      CONSTRAINT player_standings_ibfk_2 FOREIGN KEY (player_id) REFERENCES players(player_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`,

    `CREATE TABLE IF NOT EXISTS scorecards (
      scorecard_id INT NOT NULL AUTO_INCREMENT,
      player_id VARCHAR(50) NOT NULL,
      event_id INT NOT NULL,
      round_number INT NOT NULL,
      total_score_gross INT,
      total_score_net INT,
      out_score INT,
      in_score INT,
      total_putts INT,
      total_gir INT,
      fairways_hit INT,
      fairways_possible INT,
      sand_saves INT,
      sand_attempts INT,
      penalties INT,
      longest_drive DECIMAL(5,1),
      driving_accuracy DECIMAL(5,2),
      scrambling_percentage DECIMAL(5,2),
      completed TINYINT(1) DEFAULT 0,
      PRIMARY KEY (scorecard_id),
      UNIQUE KEY player_event_round_unique (player_id, event_id, round_number),
      KEY event_id (event_id),
      CONSTRAINT scorecards_ibfk_1 FOREIGN KEY (player_id) REFERENCES players(player_id),
      CONSTRAINT scorecards_ibfk_2 FOREIGN KEY (event_id) REFERENCES events(event_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`,

    `CREATE TABLE IF NOT EXISTS scorecard_details (
      detail_id INT NOT NULL AUTO_INCREMENT,
      scorecard_id INT NOT NULL,
      hole_number INT NOT NULL,
      par INT NOT NULL,
      gross_score INT,
      net_score INT,
      putts INT,
      gir TINYINT(1),
      fairway_hit TINYINT(1),
      sand_saves INT,
      penalties INT,
      distance_to_pin DECIMAL(5,2),
      PRIMARY KEY (detail_id),
      UNIQUE KEY scorecard_hole_unique (scorecard_id, hole_number),
      KEY idx_scorecard_holes (scorecard_id),
      CONSTRAINT scorecard_details_ibfk_1 FOREIGN KEY (scorecard_id) REFERENCES scorecards(scorecard_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`,

    `CREATE TABLE IF NOT EXISTS course_records (
      record_id INT NOT NULL AUTO_INCREMENT,
      venue VARCHAR(255) NOT NULL,
      total_score_gross INT NOT NULL,
      total_score_net INT,
      player_id VARCHAR(50) NOT NULL,
      event_id INT NOT NULL,
      scorecard_id INT,
      record_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (record_id),
      UNIQUE KEY venue_unique (venue),
      KEY player_id (player_id),
      KEY event_id (event_id),
      KEY course_records_ibfk_3 (scorecard_id),
      CONSTRAINT course_records_ibfk_1 FOREIGN KEY (player_id) REFERENCES players(player_id),
      CONSTRAINT course_records_ibfk_2 FOREIGN KEY (event_id) REFERENCES events(event_id),
      CONSTRAINT course_records_ibfk_3 FOREIGN KEY (scorecard_id) REFERENCES scorecards(scorecard_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`,

    `CREATE TABLE IF NOT EXISTS hole_in_ones (
      achievement_id INT NOT NULL AUTO_INCREMENT,
      player_id VARCHAR(50) NOT NULL,
      event_id INT NOT NULL,
      scorecard_id INT NOT NULL,
      hole_number INT NOT NULL,
      par INT NOT NULL,
      achievement_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (achievement_id),
      UNIQUE KEY player_event_hole_unique (player_id, event_id, hole_number),
      KEY event_id (event_id),
      KEY scorecard_id (scorecard_id),
      CONSTRAINT hole_in_ones_ibfk_1 FOREIGN KEY (player_id) REFERENCES players(player_id),
      CONSTRAINT hole_in_ones_ibfk_2 FOREIGN KEY (event_id) REFERENCES events(event_id),
      CONSTRAINT hole_in_ones_ibfk_3 FOREIGN KEY (scorecard_id) REFERENCES scorecards(scorecard_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`,

    `CREATE TABLE IF NOT EXISTS team_members (
      team_member_id INT NOT NULL AUTO_INCREMENT,
      team_id VARCHAR(50) NOT NULL,
      player_id VARCHAR(50) NOT NULL,
      join_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      leave_date TIMESTAMP NULL,
      is_active TINYINT(1) DEFAULT 1,
      PRIMARY KEY (team_member_id),
      UNIQUE KEY team_player_active (team_id, player_id, is_active),
      KEY idx_player_teams (player_id),
      KEY idx_team_members (team_id),
      CONSTRAINT team_members_ibfk_1 FOREIGN KEY (team_id) REFERENCES players(player_id),
      CONSTRAINT team_members_ibfk_2 FOREIGN KEY (player_id) REFERENCES players(player_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`,

    `CREATE TABLE IF NOT EXISTS player_statistics (
      stat_id INT NOT NULL AUTO_INCREMENT,
      player_id VARCHAR(50) NOT NULL,
      tour_id INT NOT NULL,
      stat_date DATE NOT NULL,
      events_played INT DEFAULT 0,
      wins INT DEFAULT 0,
      top_5 INT DEFAULT 0,
      top_10 INT DEFAULT 0,
      total_points INT DEFAULT 0,
      average_score DECIMAL(5,2),
      average_position DECIMAL(5,2),
      best_finish INT,
      worst_finish INT,
      prize_money DECIMAL(10,2),
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (stat_id),
      UNIQUE KEY player_tour_date (player_id, tour_id, stat_date),
      KEY tour_id (tour_id),
      KEY idx_player_tour_stats (player_id, tour_id),
      KEY idx_stat_date (stat_date),
      CONSTRAINT player_statistics_ibfk_1 FOREIGN KEY (player_id) REFERENCES players(player_id),
      CONSTRAINT player_statistics_ibfk_2 FOREIGN KEY (tour_id) REFERENCES tours(tour_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`,

    `CREATE TABLE IF NOT EXISTS event_statistics (
      stat_id INT NOT NULL AUTO_INCREMENT,
      event_id INT NOT NULL,
      stat_type ENUM('average_score','eagles','birdies','pars','bogeys','double_bogeys','other') NOT NULL,
      stat_value DECIMAL(10,3),
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (stat_id),
      KEY idx_event_stats (event_id, stat_type),
      CONSTRAINT event_statistics_ibfk_1 FOREIGN KEY (event_id) REFERENCES events(event_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`,

    `CREATE TABLE IF NOT EXISTS notifications_sent (
      notification_id INT NOT NULL AUTO_INCREMENT,
      notification_type ENUM('new_event','course_record','hole_in_one','weekly_standings','event_winner') NOT NULL,
      reference_id INT NOT NULL,
      reference_type ENUM('event','record','achievement','tour') NOT NULL,
      sent_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      webhook_url VARCHAR(255),
      response_status INT,
      PRIMARY KEY (notification_id),
      KEY idx_notification_type (notification_type, reference_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`
  ];
}

/**
 * Get SQLite index creation statements
 */
function getSQLiteIndexes() {
  return [
    `CREATE INDEX IF NOT EXISTS idx_scorecard_holes ON scorecard_details(scorecard_id)`,
    `CREATE INDEX IF NOT EXISTS idx_player_teams ON team_members(player_id)`,
    `CREATE INDEX IF NOT EXISTS idx_team_members ON team_members(team_id)`,
    `CREATE INDEX IF NOT EXISTS idx_player_tour_stats ON player_statistics(player_id, tour_id)`,
    `CREATE INDEX IF NOT EXISTS idx_stat_date ON player_statistics(stat_date)`,
    `CREATE INDEX IF NOT EXISTS idx_event_stats ON event_statistics(event_id, stat_type)`,
    `CREATE INDEX IF NOT EXISTS idx_notification_type ON notifications_sent(notification_type, reference_id)`
  ];
}

/**
 * Check if a column exists in a table (MySQL)
 * @param {Object} connection - The database connection wrapper
 * @param {string} tableName - The table name
 * @param {string} columnName - The column name
 * @returns {Promise<boolean>}
 */
async function columnExistsMySQL(connection, tableName, columnName) {
  const result = await connection.query(
      `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS 
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
      [tableName, columnName]
  );
  // Handle both mysql2 formats: [[rows], fields] or just rows
  const rows = Array.isArray(result[0]) ? result[0] : result;
  return rows && rows.length > 0;
}

/**
 * Check if a column exists in a table (SQLite)
 * @param {Object} connection - The database connection wrapper
 * @param {string} tableName - The table name
 * @param {string} columnName - The column name
 * @returns {Promise<boolean>}
 */
async function columnExistsSQLite(connection, tableName, columnName) {
  const result = await connection.query(`PRAGMA table_info(${tableName})`);
  return result.some(col => col.name === columnName);
}

/**
 * Run migrations for existing MySQL schemas
 * @param {Object} connection - The database connection wrapper
 * @returns {Promise<void>}
 */
async function runMySQLMigrations(connection) {
  console.log('Checking for pending MySQL migrations...');

  // Migration 1: scorecard_details - rename score to gross_score, add net_score
  const hasGrossScoreDetails = await columnExistsMySQL(connection, 'scorecard_details', 'gross_score');
  if (!hasGrossScoreDetails) {
    const hasOldScoreColumn = await columnExistsMySQL(connection, 'scorecard_details', 'score');

    if (hasOldScoreColumn) {
      console.log('Migrating scorecard_details: renaming score to gross_score...');
      await connection.query(`ALTER TABLE scorecard_details CHANGE COLUMN score gross_score INT NULL DEFAULT NULL`);
    }

    console.log('Migrating scorecard_details: adding net_score column...');
    try {
      await connection.query(`ALTER TABLE scorecard_details ADD COLUMN net_score INT NULL DEFAULT NULL AFTER gross_score`);
    } catch (err) {
      if (err.code !== 'ER_DUP_FIELDNAME') throw err;
      console.log('  net_score column already exists, skipping...');
    }
  } else {
    console.log('scorecard_details already migrated, skipping...');
  }

  // Migration 2: scorecards - rename total_score to total_score_gross, add total_score_net
  const hasTotalScoreGross = await columnExistsMySQL(connection, 'scorecards', 'total_score_gross');
  if (!hasTotalScoreGross) {
    const hasOldTotalScore = await columnExistsMySQL(connection, 'scorecards', 'total_score');

    if (hasOldTotalScore) {
      console.log('Migrating scorecards: renaming total_score to total_score_gross...');
      await connection.query(`ALTER TABLE scorecards CHANGE COLUMN total_score total_score_gross INT NULL DEFAULT NULL`);
    }

    console.log('Migrating scorecards: adding total_score_net column...');
    try {
      await connection.query(`ALTER TABLE scorecards ADD COLUMN total_score_net INT NULL DEFAULT NULL AFTER total_score_gross`);
    } catch (err) {
      if (err.code !== 'ER_DUP_FIELDNAME') throw err;
      console.log('  total_score_net column already exists, skipping...');
    }
  } else {
    console.log('scorecards already migrated, skipping...');
  }

  // Migration 3: course_records - rename total_score to total_score_gross, add total_score_net
  const hasCourseRecordGross = await columnExistsMySQL(connection, 'course_records', 'total_score_gross');
  if (!hasCourseRecordGross) {
    const hasOldTotalScore = await columnExistsMySQL(connection, 'course_records', 'total_score');

    if (hasOldTotalScore) {
      console.log('Migrating course_records: renaming total_score to total_score_gross...');
      await connection.query(`ALTER TABLE course_records CHANGE COLUMN total_score total_score_gross INT NOT NULL`);
    }

    console.log('Migrating course_records: adding total_score_net column...');
    try {
      await connection.query(`ALTER TABLE course_records ADD COLUMN total_score_net INT NULL AFTER total_score_gross`);
    } catch (err) {
      if (err.code !== 'ER_DUP_FIELDNAME') throw err;
      console.log('  total_score_net column already exists, skipping...');
    }
  } else {
    console.log('course_records already migrated, skipping...');
  }
}

/**
 * Run migrations for existing SQLite schemas
 * @param {Object} connection - The database connection wrapper
 * @returns {Promise<void>}
 */
async function runSQLiteMigrations(connection) {
  console.log('Checking for pending SQLite migrations...');

  // Migration 1: scorecard_details - rename score to gross_score, add net_score
  const hasGrossScoreDetails = await columnExistsSQLite(connection, 'scorecard_details', 'gross_score');
  if (!hasGrossScoreDetails) {
    const hasOldScoreColumn = await columnExistsSQLite(connection, 'scorecard_details', 'score');

    if (hasOldScoreColumn) {
      console.log('Migrating scorecard_details: renaming score to gross_score...');
      await connection.query(`ALTER TABLE scorecard_details RENAME COLUMN score TO gross_score`);
    }
  }

  const hasNetScoreDetails = await columnExistsSQLite(connection, 'scorecard_details', 'net_score');
  if (!hasNetScoreDetails) {
    console.log('Migrating scorecard_details: adding net_score column...');
    await connection.query(`ALTER TABLE scorecard_details ADD COLUMN net_score INTEGER`);
  }

  if (hasGrossScoreDetails && hasNetScoreDetails) {
    console.log('scorecard_details already migrated, skipping...');
  }

  // Migration 2: scorecards - rename total_score to total_score_gross, add total_score_net
  const hasTotalScoreGross = await columnExistsSQLite(connection, 'scorecards', 'total_score_gross');
  if (!hasTotalScoreGross) {
    const hasOldTotalScore = await columnExistsSQLite(connection, 'scorecards', 'total_score');

    if (hasOldTotalScore) {
      console.log('Migrating scorecards: renaming total_score to total_score_gross...');
      await connection.query(`ALTER TABLE scorecards RENAME COLUMN total_score TO total_score_gross`);
    }
  }

  const hasTotalScoreNet = await columnExistsSQLite(connection, 'scorecards', 'total_score_net');
  if (!hasTotalScoreNet) {
    console.log('Migrating scorecards: adding total_score_net column...');
    await connection.query(`ALTER TABLE scorecards ADD COLUMN total_score_net INTEGER`);
  }

  if (hasTotalScoreGross && hasTotalScoreNet) {
    console.log('scorecards already migrated, skipping...');
  }

  // Migration 3: course_records - rename total_score to total_score_gross, add total_score_net
  const hasCourseRecordGross = await columnExistsSQLite(connection, 'course_records', 'total_score_gross');
  if (!hasCourseRecordGross) {
    const hasOldTotalScore = await columnExistsSQLite(connection, 'course_records', 'total_score');

    if (hasOldTotalScore) {
      console.log('Migrating course_records: renaming total_score to total_score_gross...');
      await connection.query(`ALTER TABLE course_records RENAME COLUMN total_score TO total_score_gross`);
    }
  }

  const hasCourseRecordNet = await columnExistsSQLite(connection, 'course_records', 'total_score_net');
  if (!hasCourseRecordNet) {
    console.log('Migrating course_records: adding total_score_net column...');
    await connection.query(`ALTER TABLE course_records ADD COLUMN total_score_net INTEGER`);
  }

  if (hasCourseRecordGross && hasCourseRecordNet) {
    console.log('course_records already migrated, skipping...');
  }
}

/**
 * Run migrations for existing schemas
 * @param {Object} connection - The database connection wrapper
 * @returns {Promise<void>}
 */
async function runMigrations(connection) {
  if (connection.type === 'sqlite') {
    await runSQLiteMigrations(connection);
  } else {
    await runMySQLMigrations(connection);
  }
  console.log('Migrations completed!');
}

/**
 * Create database schema if it doesn't exist
 * @param {Object} connection - The database connection wrapper
 * @returns {Promise<void>}
 */
async function createDatabaseSchema(connection) {
  console.log(`Creating database schema for ${connection.type}...`);

  const tables = connection.type === 'sqlite' ? getSQLiteTables() : getMySQLTables();

  for (const tableQuery of tables) {
    await connection.query(tableQuery);
  }

  // Create indexes for SQLite (MySQL indexes are in table definitions)
  if (connection.type === 'sqlite') {
    const indexes = getSQLiteIndexes();
    for (const indexQuery of indexes) {
      await connection.query(indexQuery);
    }
  }

  // Run migrations for existing schemas
  await runMigrations(connection);

  console.log('Database schema created successfully!');
}

module.exports = {
  createDatabaseSchema
};
