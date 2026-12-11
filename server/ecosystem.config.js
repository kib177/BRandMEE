module.exports = {
  apps: [{
    name: 'server',
    script: 'server.js',
    cwd: '/opt/warehouse/server',      
    watch: false,
    autorestart: true
  }]
};
