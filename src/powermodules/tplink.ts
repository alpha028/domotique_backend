import { Application } from 'express';
import type { Device } from '../types/device.js';
import moduleConfig from '../config/powermodules.json' with { type: 'json' };
import type { EnergyCapableDevice, EnergyMeasurement } from '../types/energy.js';
import { EnergyManager } from '../services/energy-manager.js';

import * as HS100 from 'hs100-api';
const { Client } = (HS100 as any);

export class TPLinkH110 implements EnergyCapableDevice {
    private ip: string;
    private alias: string;
    private client: any;
    private device: any;

    constructor(device: Device) {
        if (device.type !== 'tplink') {
            throw new Error('Invalid device type');
        }
        this.ip = device.ip;
        this.alias = device.alias;
        this.client = new Client();
    }

    private async connectDevice() {
        if (!this.device) {
            try {
                this.device = await this.client.getDevice({ host: this.ip });
                await this.device.getSysInfo();
            } catch (error) {
                console.error(`Error connecting to device ${this.ip}:`, error);
                //throw error;
            }
        }
        return this.device;
    }

    async getInfo() {
        try {
            const device = await this.connectDevice();
            const sysInfo = await device.getSysInfo();
            return {
                model: sysInfo.model,
                deviceId: sysInfo.deviceId,
                hwVersion: sysInfo.hw_ver,
                swVersion: sysInfo.sw_ver,
                alias: sysInfo.alias,
                status: sysInfo.relay_state === 1 ? 'on' : 'off',
                onTime: sysInfo.on_time,
                rssi: sysInfo.rssi
            };
        } catch (error) {
            console.error(`Error getting info from device ${this.ip}:`, error);
            //throw error;
        }
    }

    async getEnergy(): Promise<EnergyMeasurement> {
        try {
            const device = await this.connectDevice();
            
            if (!device.emeter) {
                throw new Error('Device does not support energy monitoring');
            }

            const realtime = await device.emeter.getRealtime();
            
            // Convert to our standardized format
            return {
                power: realtime.power_mw ? realtime.power_mw / 1000 : realtime.power || 0, // Convert to W if needed
                voltage: realtime.voltage_mv ? realtime.voltage_mv / 1000 : realtime.voltage || 0, // Convert to V if needed
                current: realtime.current_ma ? realtime.current_ma / 1000 : realtime.current || 0, // Convert to A if needed
                total: realtime.total_wh ? realtime.total_wh / 1000 : realtime.total || 0, // Convert to kWh
                timestamp: Date.now()
            };
        } catch (error) {
            console.error(`Error getting energy data from device ${this.ip}:`, error);
            //throw error;
        }
    }

    async turnOn() {
        try {
            const device = await this.connectDevice();
            await device.setPowerState(true);
            return { status: 'success', message: 'Device turned on' };
        } catch (error) {
            console.error(`Error turning on device ${this.ip}:`, error);
            throw error;
        }
    }

    async turnOff() {
        try {
            const device = await this.connectDevice();
            await device.setPowerState(false);
            return { status: 'success', message: 'Device turned off' };
        } catch (error) {
            console.error(`Error turning off device ${this.ip}:`, error);
            //throw error;
        }
    }
}

// Store for our TP-Link devices
const devices = new Map<string, TPLinkH110>();

// Initialize devices from config
const initializeDevices = () => {
    const tplinkDevices = moduleConfig.devices.filter(
        device => device.type === 'tplink' && device.model === 'H110'
    );

    for (const device of tplinkDevices) {
        try {
            const tplinkDevice = new TPLinkH110(device);
            devices.set(device.ip, tplinkDevice);
            // Register device with EnergyManager so it can be queried by alias
            try {
                EnergyManager.getInstance().registerDevice(device.alias ?? device.ip, tplinkDevice);
            } catch (err) {
                console.warn('Could not register TP-Link device with EnergyManager:', err);
            }
            console.log(`Initialized TP-Link device: ${device.alias} (${device.ip})`);
        } catch (error) {
            console.error(`Failed to initialize device ${device.ip}:`, error);
        }
    }
};

export function setupTPLinkRoutes(app: Application) {
    // Initialize devices when setting up routes
    initializeDevices();

    // Get all devices
    app.get('/api/devices/tplink', (req, res) => {
        const deviceList = moduleConfig.devices
            .filter(device => device.type === 'tplink' && device.model === 'H110')
            .map(({ ip, alias, type, model }) => ({
                ip,
                alias,
                type,
                model
            }));
        res.json(deviceList);
    });

    // Get device info
    app.get('/api/devices/tplink/:ip/info', async (req, res) => {
        const device = devices.get(req.params.ip);
        if (!device) {
            return res.status(404).json({ error: 'Device not found' });
        }

        try {
            const info = await device.getInfo();
            return res.json(info);
        } catch (error) {
            return res.status(500).json({ error: 'Failed to get device info' });
        }
    });

    // Get device energy (power, voltage, current, total)
    app.get('/api/devices/tplink/:ip/power', async (req, res) => {
        const device = devices.get(req.params.ip);
        if (!device) {
            return res.status(404).json({ error: 'Device not found' });
        }

        try {
            const energy = await device.getEnergy();
            return res.json(energy);
        } catch (error) {
            return res.status(500).json({ error: 'Failed to get energy data' });
        }
    });

    // Control device (on/off)
    app.post('/api/devices/tplink/:ip/control', async (req, res) => {
        const device = devices.get(req.params.ip);
        if (!device) {
            return res.status(404).json({ error: 'Device not found' });
        }

        const { action } = req.body;
        if (!action || !['on', 'off'].includes(action)) {
            return res.status(400).json({ error: 'Invalid action. Use "on" or "off"' });
        }

        try {
            const result = action === 'on' ? await device.turnOn() : await device.turnOff();
            return res.json(result);
        } catch (error) {
            return res.status(500).json({ error: `Failed to ${action} device` });
        }
    });
}
