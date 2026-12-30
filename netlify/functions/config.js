/**
 * Netlify Serverless Function: /.netlify/functions/config
 *
 * Exposes public client-safe Supabase configuration (URL + anon key)
 * from environment variables so no keys are hardcoded in the repo.
 * Returns empty strings cleanly when Supabase is not configured yet,
 * allowing the app to run seamlessly in Guest (localStorage) mode.
 */

const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Allow-Methods": "GET, OPTIONS"
};

exports.handler = async function handler(event) {
  if (event.httpMethod === "OPTIONS") {
    return {
      statusCode: 204,
      headers: JSON_HEADERS,
      body: ""
    };
  }

  if (event.httpMethod !== "GET") {
    return {
      statusCode: 405,
      headers: JSON_HEADERS,
      body: JSON.stringify({ error: "Method not allowed. Use GET." })
    };
  }

  const supabaseUrl =
    typeof process.env.SUPABASE_URL === "string" ? process.env.SUPABASE_URL.trim() : "";
  const supabaseAnonKey =
    typeof process.env.SUPABASE_ANON_KEY === "string"
      ? process.env.SUPABASE_ANON_KEY.trim()
      : "";

  return {
    statusCode: 200,
    headers: JSON_HEADERS,
    body: JSON.stringify({
      supabaseUrl,
      supabaseAnonKey
    })
  };
};
