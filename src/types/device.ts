export interface Device {
    type: string;
    model: string;
    ip: string;
    token: string;
    alias: string;
}

export interface DeviceConfig {
    devices: Device[];
}