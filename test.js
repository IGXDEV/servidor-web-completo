// test.js - Tests Automatizados Básicos
const http = require('http');
const assert = require('assert');

// Configuración
const BASE_URL = 'http://localhost:3000';

console.log(' Iniciando Tests del Servidor...');

// Helper para hacer peticiones simples (promesa)
function fetch(path) {
    return new Promise((resolve, reject) => {
        http.get(BASE_URL + path, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: data }));
        }).on('error', reject);
    });
}

async function ejecutarTests() {
    try {
        // --- TEST 1: Verificar que el Home carga ---
        console.log(' Test 1: GET / (Home)');
        const home = await fetch('/');
        
        // Verificaciones (Aserciones)
        assert.strictEqual(home.status, 200, 'El status debería ser 200');
        // Verifica que el título de la tienda aparezca en el HTML
        assert.ok(home.body.includes('Mi Tienda'), 'El HTML debería contener el título de la tienda');
        console.log('    correcto');

        // --- TEST 2: Verificar la API de Productos ---
        console.log('🔹 Test 2: GET /api/productos');
        const api = await fetch('/api/productos');
        
        assert.strictEqual(api.status, 200, 'El status de la API debería ser 200');
        assert.strictEqual(api.headers['content-type'], 'application/json', 'El Content-Type debe ser JSON');
        
        const productos = JSON.parse(api.body);
        assert.ok(Array.isArray(productos), 'La respuesta debe ser un array');
        assert.ok(productos.length >= 0, 'El array de productos debe existir');
        console.log('    Correcto');

        // --- TEST 3: Verificar ruta inexistente (404) ---
        console.log(' Test 3: GET /ruta-falsa (404)');
        const notFound = await fetch('/ruta-super-falsa');
        
        assert.strictEqual(notFound.status, 404, 'El status debería ser 404');
        
        // CORRECCIÓN: Buscamos "Error 404" que es el título exacto que envía tu server.js
        assert.ok(notFound.body.includes('Error 404'), 'El HTML debería contener el título "Error 404"');
        console.log('    correcto');

        console.log('\n** ¡TODOS LOS TESTS PASARON EXITOSAMENTE! **');
        process.exit(0); // Salir con éxito

    } catch (error) {
        console.error('\n TEST FALLIDO:');
        console.error(error.message);
        console.error('Stack:', error.stack);
        process.exit(1); // Salir con error
    }
}

// Ejecutamos el test
ejecutarTests();