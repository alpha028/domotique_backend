import { Router } from 'express';
import moduleConfig from '../config/powermodules.json' with { type: 'json' };
import { EnergyManager } from '../services/energy-manager.js';

const router = Router();

// GET /api/devices - List devices by types
router.get('/devices', (req, res) => {
    try {
        const requestedTypes = req.query.types ? 
            (Array.isArray(req.query.types) ? req.query.types : [req.query.types]) : 
            ['tplink', 'hue', 'shelly']; // If no types specified, return all

        const filteredDevices = moduleConfig.devices
            .filter(device => requestedTypes.includes(device.type))
            .map(({ type, model, alias, min, max, overload ,subArcs}) => ({
                type,
                model,
                alias,
                min,
                max,
                overload,
                subArcs
            }));

        res.json({
            count: filteredDevices.length,
            devices: filteredDevices
        });
    } catch (error) {
        console.error('Error listing devices:', error);
        res.status(500).json({ error: 'Failed to list devices' });
    }
});

// GET /api/devices/types - List available device types
router.get('/devices/types', (_req, res) => {
    try {
    const types = [...new Set(moduleConfig.devices.map(device => device.type))];
        res.json({
            count: types.length,
            types: types
        });
    } catch (error) {
        console.error('Error listing device types:', error);
        res.status(500).json({ error: 'Failed to list device types' });
    }
});

// GET /api/devices/energy - Get energy consumption for specific devices
router.get('/devices/energy', async (req, res) => {
    try {
        const aliases = req.query.alias ? 
            (Array.isArray(req.query.alias) ? req.query.alias : [req.query.alias]) : [];

        if (aliases.length === 0) {
            return res.status(400).json({ error: 'At least one device alias is required' });
        }

        const energyManager = EnergyManager.getInstance();
        const energyData = await energyManager.getEnergyByAlias(aliases as string[]);

        return res.status(200).json({
            timestamp: Date.now(),
            measurements: energyData
        });
    } catch (error) {
        console.error('Error getting energy data:', error);
        return res.status(500).json({ error: 'Failed to get energy data' });
    }
});

export { router as deviceRoutes };