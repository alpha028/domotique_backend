import type { EnergyCapableDevice, EnergyMeasurement } from '../types/energy.js';
import moduleConfig from '../config/powermodules.json' with { type: "json" };
import { TPLinkH110 } from '../powermodules/tplink.js';

export class EnergyManager {
    private static instance: EnergyManager;
    private deviceMap: Map<string, EnergyCapableDevice>;

    private constructor() {
        this.deviceMap = new Map();
    }

    public static getInstance(): EnergyManager {
        if (!EnergyManager.instance) {
            EnergyManager.instance = new EnergyManager();
        }
        return EnergyManager.instance;
    }

    public registerDevice(alias: string, device: EnergyCapableDevice) {
        this.deviceMap.set(alias, device);
    }

    public getEnergyCapableDevices(): string[] {
        return Array.from(this.deviceMap.keys());
    }

    public getRegisteredDevices(): Map<string, EnergyCapableDevice> {
        return this.deviceMap;
    }

    public async getEnergyByAlias(aliases: string[]): Promise<Record<string, EnergyMeasurement | null>> {
        const result: Record<string, EnergyMeasurement | null> = {};
        
        await Promise.all(
            aliases.map(async (alias) => {
                const device = this.deviceMap.get(alias);
                if (!device) {
                    result[alias] = null;
                    return;
                }
                
                try {
                    result[alias] = await device.getEnergy();
                } catch (error) {
                    console.error(`Error getting energy for device ${alias}:`, error);
                    result[alias] = null;
                }
            })
        );

        return result;
    }
}