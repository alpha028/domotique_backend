import { WebSocket } from 'ws';
import { EnergyManager } from './energy-manager.js';
import { ShellyDevice } from '../powermodules/shelly.js';
let overcharged:boolean = false;   
let overchargedtimer: Date | null = null; 
export class RealtimeUpdateService {
    private static instance: RealtimeUpdateService;
    private clients: Set<WebSocket>;
    private updateInterval: NodeJS.Timeout | null;
    private readonly UPDATE_INTERVAL = 1000; // Update every second

    private constructor() {
        this.clients = new Set();
        this.updateInterval = null;
        this.startUpdates();
    }

    public static getInstance(): RealtimeUpdateService {
        if (!RealtimeUpdateService.instance) {
            RealtimeUpdateService.instance = new RealtimeUpdateService();

        }
        return RealtimeUpdateService.instance;
    }

    public addClient(ws: WebSocket): void {
        this.clients.add(ws);
        console.log(`Client added. Total clients: ${this.clients.size}`);
        
        if (this.clients.size === 1) {
            
        }
    }

    public removeClient(ws: WebSocket): void {
        this.clients.delete(ws);
        console.log(`Client removed. Total clients: ${this.clients.size}`);
        
        if (this.clients.size === 0) {
        }
    }

    private async getAllDevicesEnergy() {
        const energyManager = EnergyManager.getInstance();
        const devices = energyManager.getRegisteredDevices();
        const energyData: Record<string, any> = {};
        //console.log('Fetching energy data for all devices');
        for (const [alias, device] of devices.entries()) {
            try {
                //console.log(`Getting energy for device ${alias}`);
                const energy = await device.getEnergy();
                energyData[alias] = energy;
            } catch (error) {
                console.error(`Error getting energy data for ${alias}:`, error);
                energyData[alias] = { error: 'Failed to get energy data' };
            }
        }
        //cehck energies
        //add date time to log
        //console.log(`[${new Date().toISOString()}] Current house power: ${energyData["house"].power}W, Tesla charger power: ${energyData["Tesla_charger"].power}W`);
        if(energyData["house"].power > 11900 && energyData["Tesla_charger"].power > 0)
        {
            console.log(`Overload de la maison detecte - coupure de la charge de la Tesla`);
            
            overcharged = true;
            overchargedtimer = new Date();
            const teslaDevice = devices.get("Tesla_charger");
            if(teslaDevice)
            {
                await (teslaDevice as ShellyDevice).turnOff();
                console.log("Tesla charger deactivated.");
            }
        }

        const curentTime = new Date();
        //compare curentTime with overchargedtimer + 5 minutes
        if(overcharged && overchargedtimer)
        {

                if(overcharged && energyData["house"].power < 7000 && curentTime)
                {
                    console.log("Night time detected - end of overcharged state.");
                    overcharged = false;
                    overchargedtimer = null;
                    //select dvice with alias "tesla" and turn it on
                    const teslaDevice = devices.get("Tesla_charger");
                    if(teslaDevice)
                    {
                        await (teslaDevice as ShellyDevice).turnOn();
                        console.log("Tesla charger reactivated.");
                    }
                }
        }

        return energyData;
    }

    private async broadcastUpdates() {
        if (this.clients.size === 0)
            {
                const energyData = await this.getAllDevicesEnergy();
             return;
             }
        //console.log('Broadcasting realtime updates to clients');
        try {
            const energyData = await this.getAllDevicesEnergy();
            const message = JSON.stringify({
                type: 'energy_update',
                timestamp: Date.now(),
                data: energyData
            });

            this.clients.forEach(client => {
                if (client.readyState === WebSocket.OPEN) {
                    client.send(message);
                }
            });
        } catch (error) {
            console.error('Error broadcasting updates:', error);
        }
    }

    private startUpdates(): void {
        if (this.updateInterval) return;
        
        console.log('Starting realtime updates');
        this.updateInterval = setInterval(
            () => this.broadcastUpdates(),
            this.UPDATE_INTERVAL
        );
    }

    private stopUpdates(): void {
        if (!this.updateInterval) return;
        
        console.log('Stopping realtime updates');
        clearInterval(this.updateInterval);
        this.updateInterval = null;
    }
}