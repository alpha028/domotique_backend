import { EnergyManager } from './energy-manager.js';
import { DatabaseService } from './database.js';
import dbConfig from '../config/database.json' with { type: 'json' };
import { EnergyCapableDevice } from '../types/energy.js';

export class EnergyLoggingService {
    private static instance: EnergyLoggingService;
    private energyManager: EnergyManager;
    private dbService: DatabaseService;
    private loggingInterval: ReturnType<typeof setInterval> | null = null;

    private constructor() {
        this.energyManager = EnergyManager.getInstance();
        this.dbService = DatabaseService.getInstance();
    }
    public static getInstance(): EnergyLoggingService {
        if (!EnergyLoggingService.instance) {
            EnergyLoggingService.instance = new EnergyLoggingService();
        }
        return EnergyLoggingService.instance;
    }

    public async logMeasurements(device: EnergyCapableDevice): Promise<void> {
        try {
            
            
            const timestamp = new Date();
                if (device.lastPowerMeasurement) {
                    await this.dbService.saveMeasurement(
                        device.alias,
                        device.lastPowerMeasurement.power,
                        device.lastPowerMeasurement.voltage,
                        device.lastPowerMeasurement.current,
                        device.lastPowerMeasurement.total,
                        timestamp
                    );
                }
            
        } catch (error) {
            console.error('Error logging measurements:', error);
        }
    }
}