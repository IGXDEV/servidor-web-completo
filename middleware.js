const crypto = require('crypto');

// Middleware de Logs
const logger = (ctx) => {
    const { method, url } = ctx.request;
    const start = Date.now();
    
    // Usamos 'finish' para capturar el tiempo exacto cuando la respuesta se envía al cliente
    ctx.response.on('finish', () => {
        const duration = Date.now() - start;
        console.log(`[${new Date().toISOString()}] ${method} ${url} - ${duration}ms`);
    });
};

// Middleware CORS
const cors = (ctx) => {
    ctx.response.setHeader('Access-Control-Allow-Origin', '*');
    ctx.response.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    ctx.response.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    
    // Responder inmediatamente a peticiones Pre-flight
    if (ctx.request.method === 'OPTIONS') {
        ctx.response.writeHead(204);
        ctx.response.end();
        return; 
    }
};

// Middleware para leer JSON del body
const jsonParser = async (ctx) => {
    if (ctx.request.headers['content-type'] === 'application/json') {
        return new Promise((resolve, reject) => {
            let body = '';
            ctx.request.on('data', chunk => body += chunk.toString());
            ctx.request.on('end', () => {
                try {
                    ctx.body = JSON.parse(body);
                    resolve();
                } catch (err) {
                    console.error("Error parseando JSON", err);
                    ctx.body = {};
                    resolve();
                }
            });
            ctx.request.on('error', reject);
        });
    }
};

// Middleware de Sesiones
// ADVERTENCIA: Almacenamiento en memoria (volátil). Se reinicia si el servidor se detiene.
const sessions = {}; 

const sessionManager = (ctx) => {
    const cookieHeader = ctx.request.headers.cookie || '';
    const match = cookieHeader.match(/sessionId=([\w-]+)/);
    const sessionId = match ? match[1] : null;

    // Recuperar usuario si existe sesión válida
    if (sessionId && sessions[sessionId]) {
        ctx.user = sessions[sessionId];
    }

    // Helpers inyectados en el contexto (ctx)
    ctx.login = (userData) => {
        const newId = crypto.randomUUID();
        sessions[newId] = userData;
        ctx.response.setHeader('Set-Cookie', `sessionId=${newId}; HttpOnly; Path=/`);
    };

    ctx.logout = () => {
        if (sessionId) delete sessions[sessionId];
        ctx.response.setHeader('Set-Cookie', 'sessionId=; HttpOnly; Path=/; Max-Age=0');
    };
};

// Middleware de Monitoreo de Rendimiento
const metrics = {
    totalRequests: 0,
    totalTime: 0,
    paths: {} 
};

const performanceMonitor = (ctx) => {
    const start = process.hrtime();
    metrics.totalRequests++;

    ctx.response.on('finish', () => {
        const diff = process.hrtime(start);
        // Convertimos tupla [segundos, nanosegundos] a milisegundos
        const timeInMs = (diff[0] * 1000) + (diff[1] / 1e6);
        
        metrics.totalTime += timeInMs;
        
        const cleanPath = ctx.request.url.split('?')[0];
        
        if (!metrics.paths[cleanPath]) {
            metrics.paths[cleanPath] = { hits: 0, totalTime: 0, average: 0 };
        }
        
        const p = metrics.paths[cleanPath];
        p.hits++;
        p.totalTime += timeInMs;
        p.average = (p.totalTime / p.hits).toFixed(2) + 'ms';
    });
};

// Función para obtener estadísticas actuales
performanceMonitor.getStats = () => metrics;

module.exports = {
    logger,
    cors,
    jsonParser,
    sessionManager,
    performanceMonitor
};