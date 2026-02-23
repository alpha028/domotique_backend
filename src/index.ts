import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import { createServer } from 'http';
import { config } from 'dotenv';
import cors from 'cors';
import { setupTPLinkRoutes } from './powermodules/tplink.js';
import { setupShellyRoutes } from './powermodules/shelly.js';
import { deviceRoutes } from './routes/devices.js';
import { EnergyLoggingService } from './services/energy-logging.js';
import { RealtimeUpdateService } from './services/realtime-updates.js';
import moduleConfig from './config/powermodules.json' with { type: 'json' };
import type { Device } from './types/device.js';

// Load environment variables
config();

// Start energy logging service
const energyLoggingService = EnergyLoggingService.getInstance();


const app = express();
const server = createServer(app);
const wss = new WebSocketServer({ server });

// Middleware
app.use(cors({
    origin: '*', // Allow all origins
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'], // Allow all common HTTP methods
    allowedHeaders: ['Content-Type', 'Authorization'] // Allow common headers
}));
app.use(express.json());

// Initialize RealtimeUpdateService
const realtimeService = RealtimeUpdateService.getInstance();

// WebSocket connection handling
wss.on('connection', (ws: WebSocket) => {
    console.log('New WebSocket client connected');
    
    // Add client to realtime updates service
    realtimeService.addClient(ws);

    // Send initial configuration
    const devices = moduleConfig.devices.map(({ ip, alias, type, model }) => ({
        ip,
        alias,
        type,
        model
    }));
    ws.send(JSON.stringify({ type: 'init', devices }));

    ws.on('message', (message: string) => {
        try {
            const data = JSON.parse(message.toString());
            console.log('Received:', data);
            // Handle different message types here
        } catch (error) {
            console.error('Error parsing message:', error);
        }
    });

    ws.on('close', () => {
        console.log('Client disconnected');
        realtimeService.removeClient(ws);
    });

    ws.on('error', (error) => {
        console.error('WebSocket error:', error);
        realtimeService.removeClient(ws);
    });
});

// Setup routes
app.use('/api', deviceRoutes); // Global device routes
setupTPLinkRoutes(app); // TP-Link specific routes
setupShellyRoutes(app); // Shelly specific routes

// Basic health check route
app.get('/health', (req, res) => {
    res.json({ status: 'ok' });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});