export interface EnergyMeasurement {
    power: number;      // Puissance instantanée en watts
    voltage: number;    // Tension en volts
    current: number;    // Courant en ampères
    total: number;      // Consommation totale en kWh
    timestamp: number;  // Horodatage de la mesure

}

export interface EnergyCapableDevice {
    getEnergy(): Promise<EnergyMeasurement>;
    ip: string;
    alias: string;
    lastPowerMeasurement: EnergyMeasurement | null;
}