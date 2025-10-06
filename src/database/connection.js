/**
 * Database connection setup
 */
// const mysql = require('mysql2/promise');
// const { dbConfig } = require('../../config/config');

// /**
//  * Create a database connection
//  * @returns {Promise<Object>} - The database connection object
//  */
// async function createConnection() {
//   try {
//     console.log('Creating database connection...');
//     // const connection = await mysql.createConnection(dbConfig);
//     const connection = await mysql.createPool(dbConfig);
//     console.log('Database connection established.');
//     return connection;
//   } catch (error) {
//     console.error('Error creating database connection:', error.message);
//     throw error;
//   }
// }

// module.exports = {
//   createConnection
// };

const { DB_TYPE, dbConfig, sqliteConfig } = require('../../config/config');

let dbModule;
let connectionMethod;

// Determine which database module to use
if (DB_TYPE === 'sqlite') {
  dbModule = require('better-sqlite3');
  connectionMethod = createSQLiteConnection;
} else {
  dbModule = require('mysql2/promise');
  connectionMethod = createMySQLConnection;
}

/**
 * Create a MySQL database connection
 * @returns {Promise<Object>} - The database connection object
 */
async function createMySQLConnection() {
  try {
    console.log('Creating MySQL database connection...');
    const mysql = require('mysql2/promise');
    const connection = await mysql.createPool(dbConfig);
    console.log('MySQL database connection established.');
    return {
      type: 'mysql',
      connection,
      query: async (sql, params) => connection.query(sql, params)
    };
  } catch (error) {
    console.error('Error creating MySQL database connection:', error.message);
    throw error;
  }
}

async function createSQLiteConnection() {
  try {
    console.log('Creating SQLite database connection...');
    const Database = require('better-sqlite3');
    const path = require('path');
    const fs = require('fs');
    
    // Ensure the directory exists
    const dbDir = path.dirname(sqliteConfig.filename);
    if (!fs.existsSync(dbDir)) {
      fs.mkdirSync(dbDir, { recursive: true });
    }
    
    const db = new Database(sqliteConfig.filename, { 
      verbose: sqliteConfig.verbose ? console.log : null 
    });
    
    // Enable foreign keys
    db.pragma('foreign_keys = ON');
    
    console.log('SQLite database connection established.');
    
    // Create a wrapper that mimics mysql2/promise API
    return {
      type: 'sqlite',
      connection: db,
      query: async (sql, params = []) => {
        try {
          // Sanitize parameters for SQLite
          params = sanitizeParams(params);
          
          // Store original SQL
          const originalSql = sql;
          
          // Normalize whitespace for pattern matching
          const normalizedSql = sql.replace(/\s+/g, ' ').trim();
          
          // Handle special queries FIRST before any conversion
          
          // Handle information_schema.TABLES queries
          if (normalizedSql.match(/information_schema\.TABLES/i)) {
            return await handleTableExistsQuery(db, normalizedSql, params);
          }
          
          // Handle information_schema.COLUMNS queries
          if (normalizedSql.match(/information_schema\.COLUMNS/i)) {
            return await handleColumnExistsQuery(db, normalizedSql, params);
          }
          
          // Check if this is an ON DUPLICATE KEY UPDATE query
          const hasOnDuplicateKey = normalizedSql.match(/ON\s+DUPLICATE\s+KEY\s+UPDATE/i);
          
          if (hasOnDuplicateKey) {
            return await handleUpsert(db, normalizedSql, params);
          }
          
          // Convert MySQL syntax to SQLite
          sql = convertMySQLToSQLite(sql);
          
          // Handle different query types
          if (sql.trim().toUpperCase().startsWith('SELECT') || 
              sql.trim().toUpperCase().startsWith('SHOW') ||
              sql.trim().toUpperCase().startsWith('PRAGMA')) {
            const stmt = db.prepare(sql);
            const rows = params.length > 0 ? stmt.all(...params) : stmt.all();
            return [rows];
          } else {
            const stmt = db.prepare(sql);
            const info = params.length > 0 ? stmt.run(...params) : stmt.run();
            return [{
              insertId: info.lastInsertRowid,
              affectedRows: info.changes
            }];
          }
        } catch (error) {
          console.error('SQLite query error:', error.message);
          console.error('SQL:', sql);
          console.error('Params:', params);
          throw error;
        }
      }
    };
  } catch (error) {
    console.error('Error creating SQLite database connection:', error.message);
    throw error;
  }
}


/**
 * Handle MySQL table existence queries for SQLite
 */
async function handleTableExistsQuery(db, sql, params) {
  // Extract table name from query
  const tableMatch = sql.match(/TABLE_NAME\s*=\s*['"?]?([^'"?\s]+)['"?]?/i);
  const tableName = tableMatch ? tableMatch[1] : (params.length > 0 ? params[0] : null);
  
  if (!tableName) {
    return [[]];
  }
  
  const stmt = db.prepare("SELECT name AS TABLE_NAME FROM sqlite_master WHERE type='table' AND name = ?");
  const rows = stmt.all(tableName);
  return [rows];
}

/**
 * Handle MySQL column existence queries for SQLite
 */
async function handleColumnExistsQuery(db, sql, params) {
  // Extract table name from query
  const tableMatch = sql.match(/TABLE_NAME\s*=\s*['"?]?([^'"?\s]+)['"?]?/i);
  const tableName = tableMatch ? tableMatch[1] : (params.length > 0 ? params[0] : null);
  
  if (!tableName) {
    return [[]];
  }
  
  try {
    // Use PRAGMA table_info to get column information
    const stmt = db.prepare(`PRAGMA table_info("${tableName}")`);
    const columns = stmt.all();
    
    // Transform to match MySQL information_schema.COLUMNS format
    const result = columns.map(col => ({
      COLUMN_NAME: col.name,
      DATA_TYPE: col.type,
      IS_NULLABLE: col.notnull ? 'NO' : 'YES',
      COLUMN_DEFAULT: col.dflt_value
    }));
    
    return [result];
  } catch (error) {
    console.error(`Error getting column info for table ${tableName}:`, error.message);
    return [[]];
  }
}

/**
 * Sanitize parameters for SQLite
 * @param {Array} params - Array of parameters
 * @returns {Array} - Sanitized parameters
 */
function sanitizeParams(params) {
  return params.map(param => {
    // Convert boolean to integer
    if (typeof param === 'boolean') {
      return param ? 1 : 0;
    }
    // Convert undefined to null
    if (param === undefined) {
      return null;
    }
    return param;
  });
}

/**
 * Handle MySQL's INSERT ... ON DUPLICATE KEY UPDATE for SQLite
 */
async function handleUpsert(db, sql, params) {
  // Sanitize parameters
  params = sanitizeParams(params);
  
  // Normalize the SQL
  sql = sql.replace(/\s+/g, ' ').trim();
  
  // Extract components from the SQL
  const insertMatch = sql.match(/INSERT\s+(?:IGNORE\s+)?INTO\s+(\S+)\s+\(([^)]+)\)\s+VALUES\s+\(([^)]+)\)/i);
  const updateMatch = sql.match(/ON\s+DUPLICATE\s+KEY\s+UPDATE\s+(.+)$/i);
  
  if (!insertMatch) {
    console.error('Could not parse INSERT statement:', sql);
    throw new Error('Could not parse INSERT statement');
  }
  
  const tableName = insertMatch[1].replace(/[`"]/g, '');
  const columns = insertMatch[2].split(',').map(c => c.trim().replace(/[`"]/g, ''));
  
  // Filter out null params (converted from undefined) and adjust columns
  const validParams = [];
  const validColumns = [];
  
  for (let i = 0; i < params.length; i++) {
    if (params[i] !== null || columns[i]) { // Keep nulls, just filter out missing columns
      validParams.push(params[i]);
      validColumns.push(columns[i]);
    }
  }
  
  // Try INSERT OR IGNORE first
  const insertSql = `INSERT OR IGNORE INTO ${tableName} (${validColumns.join(', ')}) VALUES (${validParams.map(() => '?').join(', ')})`;
  const insertStmt = db.prepare(insertSql);
  const insertResult = insertStmt.run(...validParams);
  
  // If a row was inserted, return success
  if (insertResult.changes > 0) {
    return [{
      insertId: insertResult.lastInsertRowid,
      affectedRows: insertResult.changes
    }];
  }
  
  // Row already exists, perform UPDATE if there's an UPDATE clause
  if (updateMatch) {
    const updateClause = updateMatch[1];
    
    // Parse the update clause
    const updateParts = [];
    const updateParams = [];
    
    // Split by comma
    const updates = updateClause.split(',').map(s => s.trim());
    
    for (const update of updates) {
      // Handle VALUES(column) syntax
      const valuesMatch = update.match(/(\S+)\s*=\s*VALUES\s*\(\s*(\S+)\s*\)/i);
      if (valuesMatch) {
        const colName = valuesMatch[1].replace(/[`"]/g, '');
        const valueCol = valuesMatch[2].replace(/[`"]/g, '');
        const colIndex = columns.indexOf(valueCol);
        
        if (colIndex >= 0) {
          updateParts.push(`${colName} = ?`);
          updateParams.push(params[colIndex]);
        }
      } 
      // Handle column = column syntax (no actual update)
      else if (update.match(/(\S+)\s*=\s*\1/i)) {
        // Skip self-assignments
        continue;
      }
      // Handle literal values like is_active = TRUE, is_active = 1
      else if (update.match(/(\S+)\s*=\s*(TRUE|FALSE|\d+)/i)) {
        const literalMatch = update.match(/(\S+)\s*=\s*(TRUE|FALSE|\d+)/i);
        const colName = literalMatch[1].replace(/[`"]/g, '');
        const value = literalMatch[2].toUpperCase() === 'TRUE' ? 1 : 
                     literalMatch[2].toUpperCase() === 'FALSE' ? 0 : 
                     parseInt(literalMatch[2]);
        updateParts.push(`${colName} = ?`);
        updateParams.push(value);
      }
      // Handle direct value assignment
      else {
        const directMatch = update.match(/(\S+)\s*=\s*(.+)/);
        if (directMatch) {
          updateParts.push(update);
        }
      }
    }
    
    if (updateParts.length > 0) {
      // Build WHERE clause based on first column (assumed to be primary key)
      const primaryKeyCol = validColumns[0];
      const primaryKeyValue = validParams[0];
      
      const updateSql = `UPDATE ${tableName} SET ${updateParts.join(', ')} WHERE ${primaryKeyCol} = ?`;
      const updateStmt = db.prepare(updateSql);
      const updateResult = updateStmt.run(...updateParams, primaryKeyValue);
      
      return [{
        insertId: 0,
        affectedRows: updateResult.changes
      }];
    }
  }
  
  // No changes made (row exists but no update needed)
  return [{
    insertId: 0,
    affectedRows: 0
  }];
}

/**
 * Convert MySQL-specific SQL to SQLite-compatible SQL
 * @param {string} sql - MySQL SQL query
 * @returns {string} - SQLite-compatible SQL query
 */
function convertMySQLToSQLite(sql) {
  // Replace AUTO_INCREMENT with AUTOINCREMENT
  sql = sql.replace(/AUTO_INCREMENT/gi, 'AUTOINCREMENT');
  
  // Replace backticks with double quotes for identifiers
  sql = sql.replace(/`/g, '"');

  // Remove database prefixes (e.g., sgt.table_name -> table_name)
  sql = sql.replace(/\b\w+\.(players|scorecards|events|tours|clubs|leaderboards|player_standings|scorecard_details|course_records|hole_in_ones|team_members|player_statistics|event_statistics|notifications_sent)\b/gi, '$1');
  
  // Handle INSERT IGNORE - must come before ON DUPLICATE KEY UPDATE handling
  sql = sql.replace(/INSERT\s+IGNORE\s+INTO/gi, 'INSERT OR IGNORE INTO');

  // Replace ON DUPLICATE KEY UPDATE with INSERT OR REPLACE
  if (sql.match(/INSERT INTO.*ON DUPLICATE KEY UPDATE/i)) {
    sql = sql.replace(/INSERT INTO/i, 'INSERT OR REPLACE INTO');
    sql = sql.replace(/ON DUPLICATE KEY UPDATE.*/i, '');
  }
  
  // Replace VALUES() function calls in ON DUPLICATE KEY UPDATE
  sql = sql.replace(/VALUES\(([^)]+)\)/g, '$1');
  
  // Replace CURDATE() with date('now')
  sql = sql.replace(/CURDATE\(\)/gi, "date('now')");
  
  // Replace NOW() with datetime('now')
  sql = sql.replace(/NOW\(\)/gi, "datetime('now')");
  
  // Replace CURRENT_TIMESTAMP with datetime('now')
  sql = sql.replace(/CURRENT_TIMESTAMP/gi, "datetime('now')");
  
  // Replace DATE_SUB with date() function
  sql = sql.replace(/DATE_SUB\(([^,]+),\s*INTERVAL\s+(\d+)\s+DAY\)/gi, "date($1, '-$2 days')");
  sql = sql.replace(/DATE_ADD\(([^,]+),\s*INTERVAL\s+(\d+)\s+DAY\)/gi, "date($1, '+$2 days')");
  
    // Replace information_schema.TABLES queries
  if (sql.match(/information_schema\.TABLES/i)) {
    sql = sql.replace(/SELECT\s+TABLE_NAME\s+FROM\s+information_schema\.TABLES/gi, 'SELECT name FROM sqlite_master');
    sql = sql.replace(/TABLE_SCHEMA\s*=\s*DATABASE\(\)/gi, "type='table'");
    sql = sql.replace(/AND\s+TABLE_NAME\s*=/gi, "AND name =");
  }
  
  // // Replace information_schema.COLUMNS queries
  // if (sql.match(/information_schema\.COLUMNS/i)) {
  //   // SQLite uses PRAGMA table_info, which needs special handling
  //   // This is better handled in the query wrapper with special logic
  //   console.warn('COLUMNS query detected - may need special handling');
  // }
  
  return sql;
}

/**
 * Close the database connection
 * @param {Object} connection - The database connection wrapper
 * @returns {Promise<void>}
 */
async function closeConnection(connection) {
  if (connection.type === 'mysql') {
    await connection.connection.end();
    console.log('MySQL connection closed.');
  } else if (connection.type === 'sqlite') {
    connection.connection.close();
    console.log('SQLite connection closed.');
  }
}

/**
 * Create a database connection (factory method)
 * @returns {Promise<Object>} - The database connection object
 */
async function createConnection() {
  return await connectionMethod();
}

module.exports = {
  createConnection,
  closeConnection,
  DB_TYPE
};