#!/usr/bin/env node
/**
 * IndexNow submission helper for cscodeprep.com
 * Usage: node scripts/push-indexnow.js [limit]
 */

const fs = require("fs");
const path = require("path");
const https = require("https");

const KEY = process.env.INDEXNOW_KEY || "4533ed95e6cd5aeaf7d1d3e47e3bc308";
const limit = Number(process.argv[2] || 0);

const xml = fs.readFileSync(path.resolve(__dirname, "..", "sitemap.xml"), "utf8");
let urlList = Array.from(xml.matchAll(/<loc>([^<]+)<\/loc>/g)).map((m) => m[1]);
if (limit > 0) urlList = urlList.slice(0, limit);

const payload = JSON.stringify({
  host: "cscodeprep.com",
  key: KEY,
  keyLocation: `https://cscodeprep.com/${KEY}.txt`,
  urlList,
});

const req = https.request(
  {
    hostname: "api.indexnow.org",
    path: "/indexnow",
    method: "POST",
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Length": Buffer.byteLength(payload),
    },
  },
  (res) => {
    let body = "";
    res.on("data", (chunk) => (body += chunk));
    res.on("end", () => {
      console.log(`IndexNow status: ${res.statusCode} (${urlList.length} URLs submitted)`);
      if (body) console.log(body);
    });
  }
);

req.on("error", (err) => {
  console.error("IndexNow request failed:", err.message);
  process.exit(1);
});

req.write(payload);
req.end();
