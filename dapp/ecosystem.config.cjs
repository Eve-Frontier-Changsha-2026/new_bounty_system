module.exports = {
  apps: [
    {
      name: 'eve-frontier-indexer',
      script: 'tsx',
      args: 'scripts/watch_sync.ts',
      interpreter: 'none',
      env: {
        NODE_ENV: 'production',
      },
      restart_delay: 5000,
      max_memory_restart: '500M'
    }
  ]
};
