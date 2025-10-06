/**
 * Discord webhook notifications
 */
const fetch = require('node-fetch');
const { DISCORD_WEBHOOKS } = require('../../config/config');

/**
 * Webhook queue to handle rate limiting
 */
const webhookQueue = (() => {
  const queue = [];
  let processing = false;
  const waitTime = 2500; // 2.5 seconds between webhook sends
  
  // Process the next item in the queue
  const processNext = async () => {
    if (queue.length === 0) {
      processing = false;
      return;
    }
    
    processing = true;
    const item = queue.shift();
    
    try {
      if (item.type === 'hole-in-one') {
        await sendHoleInOneNotification(
          item.playerName, 
          item.venue, 
          item.holeNumber, 
          item.par, 
          item.eventName, 
          item.playerAvatarUrl,
          item.scorecardUrl
        );
      } else if (item.type === 'event-added') {
        await sendNewEventNotification(
          item.eventName,
          item.venue, 
          item.eventDate, 
          item.eventImageUrl
        );
      } else if (item.type === 'weekly-standings') {
        await sendWeeklyStandingsSummary(
          item.toursStandings,
          item.statsType
        );
      } else if (item.type === 'weekly-winners') {
        await sendWeeklyEventWinners(
          item.eventWinners,
          item.statsType
        );
      } else {
        // Default to course record notification
        await sendCourseRecordNotification(
          item.playerName, 
          item.venue, 
          item.oldRecord, 
          item.newRecord, 
          item.roundData,
          item.eventName,
          item.playerAvatarUrl,
          item.scorecardUrl
        );
      }
    } catch (error) {
      console.error('Error in webhook queue processor:', error);
    }
    
    // Wait before processing next item
    setTimeout(() => {
      processNext();
    }, waitTime);
  };
  
  // Add a notification to the queue
  return {
    addToQueue: (item) => {
      console.log(`Queueing webhook for ${item.type || 'course record'}`);
      queue.push(item);
      
      if (!processing) {
        processNext();
      }
    }
  };
})();

/**
 * Queue a course record notification
 * @param {string} playerName - Player name
 * @param {string} venue - Venue name
 * @param {string|number} oldRecord - Previous record score
 * @param {string|number} newRecord - New record score
 * @param {string} roundData - Round info
 * @param {string} eventName - Event name
 * @param {string} playerAvatarUrl - Player avatar URL
 */
function notifyCourseRecord(playerName, venue, oldRecord, newRecord, roundData, eventName, playerAvatarUrl, scorecardUrl) {
  webhookQueue.addToQueue({
    type: 'course-record',
    playerName,
    venue,
    oldRecord,
    newRecord,
    roundData,
    eventName,
    playerAvatarUrl,
    scorecardUrl
  });
}

/**
 * Queue a hole-in-one notification
 * @param {string} playerName - Player name
 * @param {string} venue - Venue name
 * @param {number} holeNumber - Hole number
 * @param {number} par - Par for the hole
 * @param {string} eventName - Event name
 * @param {string} playerAvatarUrl - Player avatar URL
 */
function notifyHoleInOne(playerName, venue, holeNumber, par, eventName, playerAvatarUrl, scorecardUrl) {
  webhookQueue.addToQueue({
    type: 'hole-in-one',
    playerName,
    venue,
    holeNumber,
    par,
    eventName,
    playerAvatarUrl,
    scorecardUrl
  });
}

/**
 * Queue a new event notification
 * @param {string} eventName - Event name
 * @param {string} venue - Venue name
 * @param {string} eventDate - Event date
 * @param {string} eventImageUrl - Event image URL
 */
function notifyNewEvent(eventName, venue, eventDate, eventImageUrl) {
  webhookQueue.addToQueue({
    type: 'event-added',
    eventName,
    venue,
    eventDate,
    eventImageUrl
  });
}

function notifyWeeklyStandings(toursStandings) {
  webhookQueue.addToQueue({
    type: 'weekly-standings',
    toursStandings,
    statsType: 'gross'
  });

  webhookQueue.addToQueue({
    type: 'weekly-standings',
    toursStandings,
    statsType: 'net'
  });
}

function notifyEventWinners(eventWinners) {
  webhookQueue.addToQueue({
    type: 'weekly-winners',
    eventWinners,
    statsType: 'gross'
  });

  webhookQueue.addToQueue({
    type: 'weekly-winners',
    eventWinners,
    statsType: 'net'
  });
}

/**
 * Send Discord webhook for hole-in-one notification
 * @param {string} playerName - Player name
 * @param {string} venue - Venue name
 * @param {number} holeNumber - Hole number
 * @param {number} par - Par for the hole
 * @param {string} eventName - Event name
 * @param {string} playerAvatarUrl - Player avatar URL
 * @returns {Promise<void>}
 */
async function sendHoleInOneNotification(playerName, venue, holeNumber, par, eventName, playerAvatarUrl, scorecardUrl) {
  console.log(`Sending Discord notification for hole-in-one at ${venue}, hole #${holeNumber}: ${playerName}`);
  
  try {
    // Validate inputs to prevent null/undefined values
    playerName = playerName || 'Unknown Player';
    venue = venue || 'Unknown Course';
    eventName = eventName || 'Tournament';
    holeNumber = holeNumber || '?';
    par = par || 3;
    
    // Make sure avatar URL is absolute
    if (playerAvatarUrl && !playerAvatarUrl.startsWith('http')) {
      playerAvatarUrl = `https://simulatorgolftour.com${playerAvatarUrl.startsWith('/') ? '' : '/'}${playerAvatarUrl}`;
    }
    
    // Create a specially formatted embed for hole-in-one notifications
    const holeInOneEmbed = {
      content: null,
      embeds: [{
          title: "🎯 HOLE IN ONE! 🎯",
          description: `${playerName} just scored an ace at ${venue}!`,
          color: 16737792, // Gold color in decimal (0xFF8C00)
          url: scorecardUrl,
          fields: [
            {
              name: "Player",
              value: String(playerName).substring(0, 256),
              inline: true
            },
            {
              name: "Course",
              value: String(venue).substring(0, 256),
              inline: true
            },
            {
              name: "Tournament",
              value: String(eventName).substring(0, 256),
              inline: true
            },
            {
              name: "Hole",
              value: `#${holeNumber} (Par ${par})`,
              inline: true
            },
            {
              name: "Date",
              value: new Date().toLocaleDateString(),
              inline: true
            }
          ],
          thumbnail: {
            url: playerAvatarUrl ? 'https://simulatorgolftour.com' + playerAvatarUrl.replace('https://simulatorgolftour.com', '') : 'https://simulatorgolftour.com/public/assets/images/avatar/default-avatar.jpg'
          },
          footer: {
            text: 'Twisted Sticks Golf Club'
          },
          timestamp: new Date().toISOString()
        }]
    };
    
    // Send the webhook
    const response = await fetch(DISCORD_WEBHOOKS.GENERAL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(holeInOneEmbed)
    });
    
    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Discord webhook failed: ${response.status} ${response.statusText}\nResponse: ${errorText}`);
    }
    
    console.log('Hole-in-one notification sent successfully!');
  } catch (error) {
    console.error('Error sending hole-in-one notification:', error);
  }
}

/**
 * Send Discord webhook for course record notification
 * @param {string} playerName - Player name
 * @param {string} venue - Venue name
 * @param {string|number} oldRecord - Previous record score
 * @param {string|number} newRecord - New record score
 * @param {array} roundData - round info
 * @param {string} eventName - Event name
 * @param {string} playerAvatarUrl - Player avatar URL
 * @returns {Promise<void>}
 */
async function sendCourseRecordNotification(playerName, venue, oldRecord, newRecord, roundData, eventName, playerAvatarUrl, scorecardUrl) {
  console.log(`Sending Discord notification for new course record at ${venue}: ${playerName} scored ${newRecord}`);
  
  try {
    const isTeam = playerName.includes(' & ');
    const fields = [
      {
        name: `${isTeam ? 'Team' : 'Player'}`,
        value: playerName,
        inline: true
      },
      {
        name: 'Venue',
        value: venue,
        inline: true
      },
      {
        name: 'Tournament',
        value: eventName,
        inline: true
      },
      {
        name: 'New Score',
        value: `${newRecord}`,
        inline: true
      }
    ]

    if (roundData.length > 1) {
      roundData.forEach(round => {
        fields.push({
          name: `Round ${round.round_number}`,
          value: round.total_score,
          inline: true
        })
      })
    }

    if (oldRecord !== 'None') {
      fields.push({
        name: 'Previous Score',
        value: `${oldRecord === null ? 'None' : oldRecord}`,
        inline: true
      })
    }

    const message = {
      content: null,
      embeds: [{
        title: `🏆 New Event ${isTeam ? 'Leaders' : 'Leader'}! 🏆`,
        // description: `${playerName} ${isTeam ? 'have' : 'has'} set a new low score at ${venue}!`,
        color: 65280, // Green color in decimal (0x00FF00 in hex)
        url: scorecardUrl,
        fields: fields,
        thumbnail: {
          url: playerAvatarUrl ? 'https://simulatorgolftour.com' + playerAvatarUrl.replace('https://simulatorgolftour.com', '') : 'https://simulatorgolftour.com/public/assets/images/avatar/default-avatar.jpg'
        },
        footer: {
          text: 'Twisted Sticks Golf Club'
        },
        timestamp: new Date().toISOString()
      }]
    };
    
    // Send the webhook
    const response = await fetch(DISCORD_WEBHOOKS.COURSE_RECORDS, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(message)
    });
    
    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Discord webhook failed: ${response.status} ${response.statusText}\nResponse: ${errorText}`);
    }
    
    console.log(`Discord notification for ${playerName} at ${venue} sent successfully!`);
  } catch (error) {
    console.error('Error sending Discord notification:', error);
  }
}

/**
 * Send Discord webhook for new event notification
 * @param {string} eventName - Event name
 * @param {string} venue - Venue name
 * @param {string} eventDate - Event date
 * @param {string} eventImageUrl - Event image URL
 * @returns {Promise<void>}
 */
async function sendNewEventNotification(eventName, venue, eventDate, eventImageUrl) {
  console.log(`Sending Discord notification for new event ${eventName} at ${venue}`);
  
  try {
    const message = {
      content: null,
      embeds: [{
        title: '🎟️ New Event! 🎟️',
        description: `${eventName} been added at ${venue}!`,
        color: 65280, // Green color in decimal (0x00FF00 in hex)
        fields: [
          {
            name: 'Event',
            value: eventName,
            inline: true
          },
          {
            name: 'Venue',
            value: venue,
            inline: true
          },
          {
            name: 'End Date',
            value: eventDate,
            inline: true
          }
        ],
        image: {
          url: eventImageUrl ? 'https://simulatorgolftour.com' + eventImageUrl.replace('https://simulatorgolftour.com', '') : 'https://simulatorgolftour.com/public/club/tour-bg.jpg'
        },
        footer: {
          text: 'Twisted Sticks Golf Club'
        },
        timestamp: new Date().toISOString()
      }]
    };
    
    // Send the webhook
    const response = await fetch(DISCORD_WEBHOOKS.GENERAL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(message)
    });
    
    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Discord webhook failed: ${response.status} ${response.statusText}\nResponse: ${errorText}`);
    }
    
    console.log(`Discord notification for ${eventName} at ${venue} sent successfully!`);
  } catch (error) {
    console.error('Error sending Discord notification:', error);
  }
}

/**
 * Send a weekly standings summary to Discord
 * @param {Array} toursStandings - Array of tour standings data
 * @returns {Promise<void>}
 */
async function sendWeeklyStandingsSummary(toursStandings, statsType) {
  console.log('Sending weekly standings summary to Discord...');
  
  try {
    // Create a single webhook message for all tours
    const embed = {
      content: null,
      embeds: []
    };
    
    // Add an embed for each tour
    for (const tourData of toursStandings) {
      if (!tourData.topGross.length && !tourData.topNet.length) {
        continue; // Skip tours with no data
      }
      
      // Create embed for this tour with gross standings
      if (statsType === 'gross' && tourData.topGross.length > 0) {
        const grossEmbed = {
          title: `📊 ${tourData.tourName} - Gross Standings`,
          url: `https://simulatorgolftour.com/tour/${tourData.tourId}`,
          color: 3447003, // Blue color in decimal
          fields: formatStandingsToFields(tourData.topGross),
          footer: {
            text: 'Twisted Sticks Golf Club'
          },
          timestamp: new Date().toISOString()
        };
        embed.embeds.push(grossEmbed);
      }
      
      // Create separate embed for net standings
      if (statsType === 'net' && tourData.topNet.length > 0) {
        const netEmbed = {
          title: `📊 ${tourData.tourName} - Net Standings`,
          url: `https://simulatorgolftour.com/tour/${tourData.tourId}`,
          color: 15105570, // Gold color in decimal
          fields: formatStandingsToFields(tourData.topNet, true),
          footer: {
            text: 'Twisted Sticks Golf Club'
          },
          timestamp: new Date().toISOString()
        };
        embed.embeds.push(netEmbed);
      }
    }
    
    // If we have no embeds, don't send the webhook
    if (embed.embeds.length === 0) {
      console.log('No standings data to send.');
      return;
    }
    
    // Send the webhook
    const response = await fetch(DISCORD_WEBHOOKS.COURSE_RECORDS, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(embed)
    });
    
    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Discord webhook failed: ${response.status} ${response.statusText}\nResponse: ${errorText}`);
    }
    
    console.log('Weekly standings summary sent successfully!');
  } catch (error) {
    console.error('Error sending weekly standings summary:', error);
  }
}

async function sendWeeklyEventWinners(eventWinners, statsType) {
  console.log('Sending weekly standings summary to Discord...');
  
  try {
    // Create a single webhook message for all tours
    const embed = {
      content: null,
      embeds: []
    };

    const embeds = {
      title: `📊 Weekly ${statsType === 'gross' ? 'Gross' : 'Net'} Winners`,
      color: statsType === 'gross' ? 3447003 : 15105570,
      fields: [],
      footer: {
        text: 'Twisted Sticks Golf Club'
      },
      timestamp: new Date().toISOString()
    };

    let eventColumn = "";
    let playerColumn = "";
    let pointsColumn = "";

    // Add an embed for each tour
    for (const eventData of eventWinners) {
      if (!eventData.topGross.length && !eventData.topNet.length) {
        continue; // Skip tours with no data
      } else if (statsType === 'net' && eventData.topNet[0].playerName.includes('&')) {
        continue
      }

      eventColumn += `${eventData.eventName}\n`;
      
      // Create embed for this tour with gross standings
      if (statsType === 'gross' && eventData.topGross.length > 0) {
        const player = eventData.topGross[0];
        playerColumn += `${player.playerName}\n`;
        pointsColumn += `\`${player.score}/${player.total}\`\n`;
      }
      
      // Create separate embed for net standings
      if (statsType === 'net' && eventData.topNet.length > 0) {
        const player = eventData.topNet[0];
        const handicapInfo = player.handicap ? ` \`[${player.handicap}]\`` : '';
        playerColumn += `${player.playerName}${handicapInfo}\n`;
        pointsColumn += `\`${player.score}/${player.total}\`\n`;
      }
    }

    embeds.fields = [
      {
        name: "Player",
        value: playerColumn,
        inline: true
      },
      {
        name: "Event",
        value: eventColumn,
        inline: true
      }
    ];

    embed.embeds = [embeds]
    
    // If we have no embeds, don't send the webhook
    if (embed.embeds.length === 0) {
      console.log('No standings data to send.');
      return;
    }
    
    // Send the webhook
    const response = await fetch(DISCORD_WEBHOOKS.GENERAL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(embed)
    });
    
    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Discord webhook failed: ${response.status} ${response.statusText}\nResponse: ${errorText}`);
    }
    
    console.log('Weekly standings summary sent successfully!');
  } catch (error) {
    console.error('Error sending weekly standings summary:', error);
  }
}

/**
 * Format standings data into Discord embed fields
 * @param {Array} standings - Array of standings objects
 * @param {boolean} isNet - Whether this is net standings (includes handicap)
 * @returns {Array} - Array of field objects for Discord embed
 */
function formatStandingsToFields(standings, isNet = false) {
  if (!standings || standings.length === 0) {
    return [{
      name: "No Data",
      value: "No standings data available.",
      inline: false
    }];
  }
  
  // Create player column
  let playerColumn = "";
  standings.forEach(player => {
    // Include handicap for net standings
    const handicapInfo = isNet && player.handicap ? ` [${player.handicap}]` : '';
    playerColumn += `\`${player.position}\` ${player.playerName}${handicapInfo}\n`;
  });
  
  // Create wins/events column
  let winsEventsColumn = "";
  standings.forEach(player => {
    winsEventsColumn += `\`${player.wins}/${player.eventsPlayed}\`\n`;
  });
  
  // Create points column
  let pointsColumn = "";
  standings.forEach(player => {
    pointsColumn += `\`${player.points}\`\n`;
  });
  
  // Create fields array
  return [
    {
      name: "Player",
      value: playerColumn,
      inline: true
    },
    {
      name: "Wins/Events",
      value: winsEventsColumn,
      inline: true
    },
    {
      name: "Points",
      value: pointsColumn,
      inline: true
    }
  ];
}


/**
 * Test a Discord webhook with a minimal message
 * @param {string} webhookUrl - The Discord webhook URL to test
 * @returns {Promise<boolean>} - Success flag
 */
async function testDiscordWebhook(webhookUrl) {
  try {
    console.log('Testing Discord webhook with minimal content...');
    
    // Simple test message
    const testMessage = {
      content: "Test message from golf tournament system"
    };
    
    // Send the webhook with minimal content
    const response = await fetch(webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(testMessage)
    });
    
    const responseText = await response.text();
    console.log(`Response status: ${response.status}`);
    
    if (!response.ok) {
      throw new Error(`Discord webhook test failed: ${response.status} ${response.statusText}\nResponse: ${responseText}`);
    }
    
    console.log('Discord webhook test successful!');
    return true;
  } catch (error) {
    console.error('Error testing Discord webhook:', error);
    return false;
  }
}

/**
 * Validate a Discord webhook URL format
 * @param {string} url - The URL to validate
 * @returns {boolean} - True if valid, false otherwise
 */
function isValidDiscordWebhookUrl(url) {
  // Discord webhook URLs typically follow this pattern
  const pattern = /^https:\/\/discord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]+$/;
  
  if (!pattern.test(url)) {
    console.error('Invalid Discord webhook URL format. URL should match pattern: https://discord.com/api/webhooks/ID/TOKEN');
    return false;
  }
  
  return true;
}

module.exports = {
  notifyCourseRecord,
  notifyHoleInOne,
  notifyNewEvent,
  notifyWeeklyStandings,
  notifyEventWinners,
  testDiscordWebhook,
  isValidDiscordWebhookUrl,
  sendWeeklyStandingsSummary,
  sendWeeklyEventWinners
};
