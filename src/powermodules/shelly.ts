import { Application } from 'express';
import axios from 'axios';
import type { Device } from '../types/device.js';
import moduleConfig from '../config/powermodules.json' with { type: 'json' };
import type { EnergyCapableDevice, EnergyMeasurement } from '../types/energy.js';
import { EnergyManager } from '../services/energy-manager.js';
import { EnergyLoggingService } from '../services/energy-logging.js';
let overcharged:boolean = false;
export class ShellyDevice implements EnergyCapableDevice {

    private model: string;
    private token: string;
    public ip: string;
    public alias: string;
    public lastPowerMeasurement: EnergyMeasurement | null = null;

    constructor(device: Device) {
        if (device.type !== 'shelly') {
            throw new Error('Invalid device type for ShellyDevice');
        }
        this.model = device.model;
        this.ip = device.ip;
        this.token = device.token;
        this.alias = device.alias || device.ip;
    }

    public getHeaders() {
        const headers: Record<string, string> = {};
        if (this.token) headers['Authorization'] = `Bearer ${this.token}`;
        return headers;
    }

    async getInfo() {
        try {
            const response = await axios.get(`http://${this.ip}/rpc/Shelly.GetStatus`, {
                headers: this.getHeaders()
            });
            return response.data;
        } catch (error) {
            console.error(`Shelly getInfo error for ${this.ip}:`, error);
            throw error;
        }
    }

    async getEnergy(): Promise<EnergyMeasurement> {
        try {
            // Try /meter/0 (Shelly plug) first
            let response;
            try {
                if(this.model === 'EM')
                {
                    response = await axios.get(`http://${this.ip}/meter/0`, {
                    headers: this.getHeaders()
                });
                }
                else
                {
                response = await axios.get(`http://${this.ip}/rpc/Switch.Getstatus?id=0`, {
                    headers: this.getHeaders()
                });
                }
                
            } catch (err) {
                // fallback to /status
                response = await axios.get(`http://${this.ip}/status`, {
                    headers: this.getHeaders()
                });
            }

            const data = response.data;
            let power: number, voltage: number, current: number, total: number;
            if(this.model === 'EM')
            {
                power = -data.emeters[0].power;
                voltage = data.emeters[0].voltage;
                current = data.emeters[0].power;
                total = data.emeters[0].total;
            }
            else
            {
                            // Normalize fields (best-effort)
                power = parseFloat(data.apower)  as number;

                voltage = (data.voltage ?? data.voltage_v ?? data.voltage_mv ?
                    (data.voltage ?? data.voltage_v ?? (data.voltage_mv / 1000)) : 0) as number;

                current = (data.current ?? data.current_a ?? 0) as number;
                if ((!current || current === 0) && power && voltage) {
                    current = voltage ? power / voltage : 0;
                }
                            // total energy: Shelly often returns "total" in Wh
                total = (data.aenergy.total ?? data.total_wh ?? data.energy_kwh ?? 0) as number;
                // if total looks like Wh (>=1000) convert to kWh
                if (total >= 1000) {
                    total = total / 1000;
                }
            }

            //logger.info(`Shelly ${this.ip} Energy - Power: ${power}W, Voltage: ${voltage}V, Current: ${current}A, Total: ${total}kWh`);
            //log mesurements
            this.lastPowerMeasurement = {
                power: Math.round((power + Number.EPSILON) * 100) / 100,
                voltage: Math.round((voltage + Number.EPSILON) * 100) / 100,
                current: Math.round((current + Number.EPSILON) * 1000) / 1000,
                total: Math.round((total + Number.EPSILON) * 1000) / 1000,
                timestamp: Date.now()
            };
            EnergyLoggingService.getInstance().logMeasurements(this);

            

            return {
                power: Math.round((power + Number.EPSILON) * 100) / 100,
                voltage: Math.round((voltage + Number.EPSILON) * 100) / 100,
                current: Math.round((current + Number.EPSILON) * 1000) / 1000,
                total: Math.round((total + Number.EPSILON) * 1000) / 1000,
                timestamp: Date.now()
            };
        } catch (error) {
            console.error(`Shelly getEnergy error for ${this.ip}:`, error);
            throw error;
        }
    }

    async turnOn() {
        try {
            // Common Shelly endpoint for relay control
            await axios.get(`http://${this.ip}/relay/0?turn=on`, {
                headers: this.getHeaders()
            });
            return { status: 'success', message: 'Device turned on' };
        } catch (error) {
            console.error(`Shelly turnOn error for ${this.ip}:`, error);
            throw error;
        }
    }

    async turnOff() {
        try {
            await axios.get(`http://${this.ip}/relay/0?turn=off`, {
                headers: this.getHeaders()
            });
            return { status: 'success', message: 'Device turned off' };
        } catch (error) {
            console.error(`Shelly turnOff error for ${this.ip}:`, error);
            throw error;
        }
    }
   
}
 async function emergencyStop(device: ShellyDevice) {
        try {
            await axios.get(`http://${device.ip}/emergency/stop`, {
                headers: device.getHeaders()
            });
            return { status: 'success', message: 'Emergency stop activated' };
        } catch (error) {
            console.error(`Shelly emergencyStop error for ${device.ip}:`, error);
            throw error;
        }
    }
// Store for our Shelly devices
const shellyDevices = new Map<string, ShellyDevice>();

export function setupShellyRoutes(app: Application) {
    // Initialize devices from config
    const devices = moduleConfig.devices.filter(d => d.type === 'shelly');

    for (const device of devices) {
        try {
            const s = new ShellyDevice(device as Device);
            shellyDevices.set(device.ip, s);
            EnergyManager.getInstance().registerDevice(device.alias ?? device.ip, s);
            console.log(`Initialized Shelly device: ${device.alias} (${device.ip})`);
        } catch (error) {
            console.error(`Failed to initialize Shelly ${device.ip}:`, error);
        }
    }

    // List shelly devices
    app.get('/api/devices/shelly', (req, res) => {
        const list = moduleConfig.devices
            .filter(d => d.type === 'shelly')
            .map(({ ip, alias, type, model }) => ({ ip, alias, type, model }));
        res.json(list);
    });

    // Get device info
    app.get('/api/devices/shelly/:ip/info', async (req, res) => {
        const device = shellyDevices.get(req.params.ip);
        if (!device) return res.status(404).json({ error: 'Device not found' });
        try {
            const info = await device.getInfo();
            return res.json(info);
        } catch (error) {
            return res.status(500).json({ error: 'Failed to get device info' });
        }
    });

    // Get device energy/power
    app.get('/api/devices/shelly/:ip/power', async (req, res) => {
        const device = shellyDevices.get(req.params.ip);
        if (!device) return res.status(404).json({ error: 'Device not found' });
        try {
            const energy = await device.getEnergy();
            return res.json(energy);
        } catch (error) {
            return res.status(500).json({ error: 'Failed to get energy data' });
        }
    });

    // Control device
    app.post('/api/devices/shelly/:ip/control', async (req, res) => {
        const device = shellyDevices.get(req.params.ip);
        if (!device) return res.status(404).json({ error: 'Device not found' });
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
