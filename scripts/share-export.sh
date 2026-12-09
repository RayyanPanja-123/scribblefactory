#!/usr/bin/env bash
# Serve the Export folder (Settings > export_directory) on the LAN, port 8000, as a page with Download / Copy caption buttons.
V=.venv/bin; [ -d $V ] || V=.venv/Scripts
exec $V/python scripts/share_export.py
