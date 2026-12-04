#!/usr/bin/env bash
# Linux and Mac: run ./start-dashboard.sh to start the dashboard from source. First run installs dependencies.
cd "$(dirname "$0")" || exit 1
if [ ! -d node_modules ]; then
  echo "Installing dependencies, this takes a minute the first time..."
  npm install || exit 1
fi
npm start
