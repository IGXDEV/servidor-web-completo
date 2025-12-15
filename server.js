const http = require('http');
const url = require('url');
const fs = require('fs').promises;
const path = require('path');
const { handleUpload } = require('./upload-helper');
const Router = require('./router');
const TemplateEngine = require('./templates');
const StaticServer = require('./static-server');
const { logger, cors, jsonParser, sessionManager, performanceMonitor } = require('./middleware'); 

// --- GESTIÓN DE DATOS ---
let productos = [];

const cargarDatos = async () => {
    try {
        const dataPath = path.join(__dirname, 'data', 'productos.json');
        const data = await fs.readFile(dataPath, 'utf8');
        productos = JSON.parse(data);
        console.log(' Productos cargados:', productos.length);
    } catch (error) {
        console.error(' Iniciando con base de datos vacía.');
        productos = [];
    }
};
cargarDatos();

const guardarProductosEnDisco = async () => {
  const rutaArchivo = path.join(__dirname, 'data', 'productos.json');
  try {
    await fs.writeFile(rutaArchivo, JSON.stringify(productos, null, 2), 'utf8');
    // Importante: Invalidamos caché de API para que los clientes reciban los nuevos datos
    invalidarApiCache(); 
  } catch (error) {
    console.error(' Error guardando datos:', error);
  }
};

// --- CONFIGURACIÓN DEL SERVIDOR ---
const router = new Router();
const templates = new TemplateEngine();
const staticServer = new StaticServer();

// El orden de los middlewares es crítico (Monitor -> Log -> CORS -> Parseo -> Sesión)
router.use(performanceMonitor);
router.use(logger);
router.use(cors);
router.use(jsonParser);
router.use(sessionManager);

// ==========================================
// RUTAS
// ==========================================

// --- ADMINISTRACIÓN ---
router.get('/admin/crear', async (ctx) => {
    if (!ctx.user || ctx.user.role !== 'admin') {
        ctx.response.writeHead(302, { 'Location': '/login' });
        return ctx.response.end();
    }
    const html = await templates.render('admin-nuevo-producto', { titulo: 'Nuevo Producto', usuario: ctx.user });
    ctx.response.writeHead(200, { 'Content-Type': 'text/html' });
    ctx.response.end(html);
});

router.post('/admin/productos/crear', async (ctx) => {
    if (!ctx.user || ctx.user.role !== 'admin') {
        ctx.response.writeHead(302, { 'Location': '/login' });
        return ctx.response.end();
    }

    const uploadDir = path.join(__dirname, 'public', 'uploads');
    // Aseguramos que la carpeta exista antes de intentar guardar
    try { await fs.mkdir(uploadDir, { recursive: true }); } catch (e) {}

    try {
        const data = await handleUpload(ctx.request, uploadDir);
        const { nombre, precio, categoria } = data.fields;
        const fotoFile = data.files.find(f => f.field === 'imagen');

        const nuevoProducto = {
            id: Date.now(),
            nombre: nombre, 
            precio: parseFloat(precio),
            categoria: categoria,
            // Mapeamos la ruta física a la ruta URL servida por static-server
            imagen: fotoFile ? `/static/uploads/${fotoFile.filename}` : '/static/img/default.png',
            comentarios: []
        };

        productos.push(nuevoProducto);
        await guardarProductosEnDisco();

        ctx.response.writeHead(302, { 'Location': '/' });
        ctx.response.end();
    } catch (error) {
        ctx.response.writeHead(500, { 'Content-Type': 'text/plain' });
        ctx.response.end("Error al subir archivo: " + error.message);
    }
});

router.get('/admin/metrics', (ctx) => {
    if (!ctx.user || ctx.user.role !== 'admin') {
        ctx.response.writeHead(403, { 'Content-Type': 'text/plain' });
        return ctx.response.end(" Acceso Denegado");
    }

    const stats = performanceMonitor.getStats();
    const uptime = process.uptime();

    const reporte = {
        estado: '🟢 Operativo',
        tiempo_activo: `${Math.floor(uptime / 60)} min ${(uptime % 60).toFixed(0)} seg`,
        resumen_global: {
            peticiones_totales: stats.totalRequests,
            latencia_promedio: (stats.totalTime / stats.totalRequests || 0).toFixed(2) + 'ms'
        },
        detalle_por_ruta: stats.paths
    };

    ctx.response.writeHead(200, { 'Content-Type': 'application/json' });
    ctx.response.end(JSON.stringify(reporte, null, 2));
});

// --- AUTENTICACIÓN ---
router.get('/login', async (ctx) => {
  if (ctx.user) {
      ctx.response.writeHead(302, { 'Location': '/' });
      return ctx.response.end();
  }
  const html = await templates.render('login', { titulo: 'Iniciar Sesión' });
  ctx.response.writeHead(200, { 'Content-Type': 'text/html' });
  ctx.response.end(html);
});

router.post('/login', async (ctx) => {
  const getBody = () => new Promise(resolve => {
      let body = '';
      ctx.request.on('data', chunk => body += chunk.toString());
      ctx.request.on('end', () => resolve(body));
  });

  const rawBody = await getBody();
  const params = new URLSearchParams(rawBody);
  
  // CREDENCIALES DE PRUEBA: admin / 1234
  if (params.get('username') === 'admin' && params.get('password') === '1234') {
      ctx.login({ username: 'Admin', role: 'admin' });
      ctx.response.writeHead(302, { 'Location': '/' });
      ctx.response.end();
  } else {
      const html = await templates.render('login', { titulo: 'Iniciar Sesión', error: 'Credenciales inválidas' });
      ctx.response.writeHead(401, { 'Content-Type': 'text/html' });
      ctx.response.end(html);
  }
});

router.get('/logout', (ctx) => {
  ctx.logout();
  ctx.response.writeHead(302, { 'Location': '/login' });
  ctx.response.end();
});

// --- PÚBLICO ---
router.get('/', async (ctx) => {
  const html = await templates.render('home', {
    titulo: 'Bienvenido',
    productos: productos.slice(0, 4),
    fecha: new Date().toLocaleDateString('es-ES'),
    usuario: ctx.user
  });
  ctx.response.writeHead(200, { 'Content-Type': 'text/html' });
  ctx.response.end(html);
});

router.get('/productos', async (ctx) => {
  const { query } = ctx;
  let filtrados = productos;
  if (query.categoria) {
    filtrados = filtrados.filter(p => p.categoria === query.categoria);
  }
  const html = await templates.render('productos', {
    titulo: 'Productos',
    productos: filtrados,
    totalProductos: filtrados.length,
    filtros: Object.keys(query).length > 0 ? query : null,
    usuario: ctx.user
  });
  ctx.response.writeHead(200, { 'Content-Type': 'text/html' });
  ctx.response.end(html);
});

router.get('/productos/:id', async (ctx) => {
  const producto = productos.find(p => p.id === parseInt(ctx.params.id));

  if (!producto) {
    const html = await templates.render('404', { titulo: 'No encontrado', mensaje: 'Producto no existe', usuario: ctx.user });
    ctx.response.writeHead(404, { 'Content-Type': 'text/html' });
    return ctx.response.end(html);
  }

  const html = await templates.render('producto-detalle', { titulo: producto.nombre, ...producto, usuario: ctx.user });
  ctx.response.writeHead(200, { 'Content-Type': 'text/html' });
  ctx.response.end(html);
});

router.post('/productos/:id/comentar', async (ctx) => {
    if (!ctx.user) {
        ctx.response.writeHead(302, { 'Location': '/login' });
        return ctx.response.end();
    }

    const idProducto = parseInt(ctx.params.id);
    const getBody = () => new Promise(resolve => {
        let body = '';
        ctx.request.on('data', chunk => body += chunk.toString());
        ctx.request.on('end', () => resolve(body));
    });

    const rawBody = await getBody();
    const texto = new URLSearchParams(rawBody).get('comentario');
    const producto = productos.find(p => p.id === idProducto);

    if (producto && texto) {
        if (!producto.comentarios) producto.comentarios = [];
        producto.comentarios.push({
            usuario: ctx.user.username,
            texto: texto,
            fecha: new Date().toLocaleDateString('es-ES')
        });
        await guardarProductosEnDisco();
    }
    ctx.response.writeHead(302, { 'Location': `/productos/${idProducto}` });
    ctx.response.end();
});

router.get('/acerca', async (ctx) => {
    const html = await templates.render('about', { titulo: 'Acerca de', usuario: ctx.user });
    ctx.response.writeHead(200, { 'Content-Type': 'text/html' });
    ctx.response.end(html);
});

// --- API (Con lógica de Caché) ---
let apiCache = { data: null, timestamp: 0, duration: 10000 };
const invalidarApiCache = () => { apiCache.data = null; };

router.get('/api/productos', (ctx) => {
    const now = Date.now();
    // Si hay caché válido (menos de 10s), servimos RAM
    if (apiCache.data && (now - apiCache.timestamp < apiCache.duration)) {
        ctx.response.writeHead(200, { 
            'Content-Type': 'application/json',
            'X-Cache': 'HIT',
            'Cache-Control': `public, max-age=${apiCache.duration / 1000}`
        });
        return ctx.response.end(apiCache.data);
    }
    // Si no, generamos respuesta y guardamos en caché
    const json = JSON.stringify(productos);
    apiCache = { data: json, timestamp: now, duration: 10000 };
    ctx.response.writeHead(200, { 'Content-Type': 'application/json', 'X-Cache': 'MISS' });
    ctx.response.end(json);
});

// ==========================================
// INICIO DEL SERVIDOR
// ==========================================

const servidor = http.createServer(async (req, res) => {
  const { method } = req;
  const parsedUrl = url.parse(req.url, true);
  
  try {
    // 1. Intentamos servir archivo estático (imágenes, css)
    const servido = await staticServer.serve(req, res);
    if (servido) return;

    // 2. Si no es estático, buscamos ruta en el Router
    const routeInfo = router.findRoute(method, parsedUrl.pathname);
    if (routeInfo) {
      await router.execute(req, res, routeInfo);
    } else {
      // 3. Fallback a 404
      const ctx404 = { request: req, response: res, user: null };
      sessionManager(ctx404); // Necesario para saber si renderizar header de usuario logueado
      const html = await templates.render('404', { titulo: 'Error 404', mensaje: 'Ruta no encontrada', usuario: ctx404.user });
      res.writeHead(404, { 'Content-Type': 'text/html' });
      res.end(html);
    }
  } catch (error) {
    console.error(error);
    res.writeHead(500);
    res.end('Error Interno del Servidor');
  }
});

servidor.listen(3000, () => {
  console.log('Servidor corriendo en http://localhost:3000');
});