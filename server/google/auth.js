import 'dotenv/config';
import { google } from 'googleapis';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const SCOPES = [
    'https://www.googleapis.com/auth/gmail.modify',
    'https://www.googleapis.com/auth/drive',
];
const TOKEN_PATH = fileURLToPath(new URL('../token.json', import.meta.url));

export const oauth = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    process.env.GOOGLE_REDIRECT_URI
);

oauth.on('tokens', (tokens) => {
    const old = fs.existsSync(TOKEN_PATH)
        ? JSON.parse(fs.readFileSync(TOKEN_PATH, 'utf8'))
        : {};
    fs.writeFileSync(TOKEN_PATH, JSON.stringify({ ...old, ...tokens }), { mode: 0o600 });
});

export function loadToken() {
    if (fs.existsSync(TOKEN_PATH)) {
        oauth.setCredentials(JSON.parse(fs.readFileSync(TOKEN_PATH, 'utf8')));
    }
}

export const isConnected = () => Boolean(oauth.credentials?.refresh_token);

export const loginUrl = (state) =>
    oauth.generateAuthUrl({
        access_type: 'offline',
        prompt: 'consent',
        scope: SCOPES,
        state,
    });

export async function finishLogin(code) {
    const { tokens } = await oauth.getToken(code);
    oauth.setCredentials(tokens);
}