import mysql from 'mysql2/promise';
import dbConfig from '../config/database.json' with { type: 'json' };

export class DatabaseService {
    private static instance: DatabaseService;
    private pool: mysql.Pool;

    private constructor() {
        this.pool = mysql.createPool({
            host: dbConfig.database.host,
            port: dbConfig.database.port,
            user: dbConfig.database.user,
            password: dbConfig.database.password,
            database: dbConfig.database.database
        });
        this.initialize().catch((error) => {
            console.error('Failed to initialize database:', error);
        });
    }

    public static getInstance(): DatabaseService {
        if (!DatabaseService.instance) {
            DatabaseService.instance = new DatabaseService();
        }
        return DatabaseService.instance;
    }

    //ajout table minutes, heures et jours pour les stats agrégées
    public async agreglastminute(): Promise<void> {
        try {
            await this.pool.query(`
                INSERT INTO energy_measurements_minutes (device_alias, power, voltage, max_power, total_kwh, timestamp)
                SELECT device_alias, AVG(power) AS power, AVG(voltage) AS voltage, MAX(power) AS max_power, MAX(total_kwh) AS total_kwh, DATE_FORMAT(timestamp, '%Y-%m-%d %H:%i:00') AS timestamp
                FROM energy_measurements
                WHERE timestamp >= NOW() - INTERVAL 1 MINUTE
                GROUP BY device_alias, DATE_FORMAT(timestamp, '%Y-%m-%d %H:%i:00');
            `);
        } catch (error) {
            console.error('Error aggregating last minute data:', error);
            throw error;
        }
    }   

    public async agreglasthour(): Promise<void> {
        try {
            await this.pool.query(`
                INSERT INTO energy_measurements_hour (device_alias, power, voltage, max_power, total_kwh, timestamp)
                SELECT device_alias, AVG(power) AS power, AVG(voltage) AS voltage, MAX(power) AS max_power, MAX(total_kwh) AS total_kwh, DATE_FORMAT(timestamp, '%Y-%m-%d %H:%i:00') AS timestamp
                FROM energy_measurements
                WHERE timestamp >= NOW() - INTERVAL 1 HOUR
                GROUP BY device_alias, DATE_FORMAT(timestamp, '%Y-%m-%d %H:%i:00');
            `);
        } catch (error) {
            console.error('Error aggregating last minute data:', error);
            throw error;
        }
    }   

    public async initialize(): Promise<void> {
        try {
            // Créer la base de données si elle n'existe pas
            const connection = await mysql.createConnection({
                host: dbConfig.database.host,
                port: dbConfig.database.port,
                user: dbConfig.database.user,
                password: dbConfig.database.password
            });

            await connection.query(`CREATE DATABASE IF NOT EXISTS ${dbConfig.database.database}`);
            await connection.end();

            // Créer la table pour les mesures d'énergie
            await this.pool.query(`
                CREATE TABLE IF NOT EXISTS energy_measurements (
                    id BIGINT AUTO_INCREMENT PRIMARY KEY,
                    device_alias VARCHAR(255) NOT NULL,
                    power DECIMAL(10, 2) NOT NULL,
                    voltage DECIMAL(7, 2) NOT NULL,
                    current DECIMAL(7, 3) NOT NULL,
                    total_kwh DECIMAL(15, 3) NOT NULL,
                    timestamp TIMESTAMP NOT NULL,
                    INDEX idx_device_timestamp (device_alias, timestamp)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
            `);

            // Créer la table pour les mesures d'énergie
            await this.pool.query(`
                CREATE TABLE IF NOT EXISTS energy_measurements_minutes (
                    id BIGINT AUTO_INCREMENT PRIMARY KEY,
                    device_alias VARCHAR(255) NOT NULL,
                    power DECIMAL(10, 2) NOT NULL,
                    voltage DECIMAL(7, 2) NOT NULL,
                    max_power DECIMAL(7, 3) NOT NULL,
                    total_kwh DECIMAL(15, 3) NOT NULL,
                    timestamp TIMESTAMP NOT NULL,
                    INDEX idx_device_timestamp (device_alias, timestamp)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
            `);



            // Créer la table pour les mesures d'énergie
            await this.pool.query(`
                CREATE TABLE IF NOT EXISTS energy_measurements_heures (
                    id BIGINT AUTO_INCREMENT PRIMARY KEY,
                    device_alias VARCHAR(255) NOT NULL,
                    power DECIMAL(10, 2) NOT NULL,
                    voltage DECIMAL(7, 2) NOT NULL,
                    max_power DECIMAL(7, 3) NOT NULL,
                    total_kwh DECIMAL(15, 3) NOT NULL,
                    timestamp TIMESTAMP NOT NULL,
                    INDEX idx_device_timestamp (device_alias, timestamp)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
            `);

            // Créer la table pour les mesures d'énergie
            await this.pool.query(`
                CREATE TABLE IF NOT EXISTS energy_measurements_jours_HP (
                    id BIGINT AUTO_INCREMENT PRIMARY KEY,
                    device_alias VARCHAR(255) NOT NULL,
                    power DECIMAL(10, 2) NOT NULL,
                    voltage DECIMAL(7, 2) NOT NULL,
                    max_power DECIMAL(7, 3) NOT NULL,
                    total_kwh DECIMAL(15, 3) NOT NULL,
                    timestamp TIMESTAMP NOT NULL,
                    INDEX idx_device_timestamp (device_alias, timestamp)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
            `);

            // Créer la table pour les mesures d'énergie
            await this.pool.query(`
                CREATE TABLE IF NOT EXISTS energy_measurements_jours_HC (
                    id BIGINT AUTO_INCREMENT PRIMARY KEY,
                    device_alias VARCHAR(255) NOT NULL,
                    power DECIMAL(10, 2) NOT NULL,
                    voltage DECIMAL(7, 2) NOT NULL,
                    max_power DECIMAL(7, 3) NOT NULL,
                    total_kwh DECIMAL(15, 3) NOT NULL,
                    timestamp TIMESTAMP NOT NULL,
                    INDEX idx_device_timestamp (device_alias, timestamp)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
            `);

            console.log('Database and tables initialized successfully');
        } catch (error) {
            console.error('Error initializing database:', error);
            throw error;
        }
    }

    public async saveMeasurement(
        deviceAlias: string,
        power: number,
        voltage: number,
        current: number,
        totalKwh: number,
        timestamp: Date
    ): Promise<void> {


        try {
            await this.pool.query(
                'INSERT INTO energy_measurements (device_alias, power, voltage, current, total_kwh, timestamp) VALUES (?, ?, ?, ?, ?, ?)',
                [deviceAlias, power, voltage, 0, totalKwh, timestamp]
            );
        } catch (error) {
            console.error(`Error saving measurement for device ${deviceAlias}:`, error);
            throw error;
        }
    }

    public async cleanupOldData(): Promise<void> {
        try {
            const cutoffDate = new Date();
            cutoffDate.setDate(cutoffDate.getDate() - dbConfig.energyLogging.retentionDays);

            await this.pool.query(
                'DELETE FROM energy_measurements WHERE timestamp < ?',
                [cutoffDate]
            );
        } catch (error) {
            console.error('Error cleaning up old data:', error);
            throw error;
        }
    }

    public async getMeasurements(
        deviceAlias: string,
        startTime: Date,
        endTime: Date
    ): Promise<any[]> {
        try {
            const [rows] = await this.pool.query(
                'SELECT * FROM energy_measurements WHERE device_alias = ? AND timestamp BETWEEN ? AND ? ORDER BY timestamp ASC',
                [deviceAlias, startTime, endTime]
            );
            return rows as any[];
        } catch (error) {
            console.error(`Error getting measurements for device ${deviceAlias}:`, error);
            throw error;
        }
    }
}