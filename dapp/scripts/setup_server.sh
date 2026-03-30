#!/bin/bash
# 🤠 EVE Frontier Indexer: One-Click Server Setup

# 1. Install Node.js & pnpm (if missing)
if ! command -v pnpm &> /dev/null; then
    echo "📦 Installing pnpm..."
    curl -fsSL https://get.pnpm.io/install.sh | sh -
    source ~/.bashrc
fi

# 2. Install PM2
if ! command -v pm2 &> /dev/null; then
    echo "🚀 Installing PM2..."
    npm install -g pm2
fi

# 3. Install Project Dependencies
echo "📥 Installing dependencies..."
pnpm install

# 4. Start Background Service
echo "⚡ Starting Continuous Indexer..."
pnpm watch

echo "✅ Indexer is now running in the background!"
echo "Use 'pm2 status' to check, and 'pm2 logs' to see the discovery of new pilots and kills."
