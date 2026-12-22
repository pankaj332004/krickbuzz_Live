// Lightweight structured logger
const Logger = {
  info: (msg) => {
    console.log(JSON.stringify({ level: "INFO", timestamp: new Date().toISOString(), msg }));
  },

  error: (msg) => {
    console.error(JSON.stringify({ level: "ERROR", timestamp: new Date().toISOString(), msg }));
  },
};

module.exports = Logger;