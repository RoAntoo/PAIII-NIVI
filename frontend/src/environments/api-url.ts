const runtime = (globalThis as typeof globalThis & { NIVI_CONFIG?: { apiUrl?: string } }).NIVI_CONFIG;

export const apiUrl = runtime?.apiUrl?.replace(/\/+$/, '') || 'https://nivi-backend-h0b3ercua7g7aacj.brazilsouth-01.azurewebsites.net';
