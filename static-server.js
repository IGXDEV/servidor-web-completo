// static-server.js BLINDADO
const fs = require('fs').promises;
const path = require('path');
const { createReadStream } = require('fs');
const url = require('url');

class StaticServer {
  constructor(publicPath = './public') {
    // Resolvemos la ruta ABSOLUTA de la carpeta public para comparar después
    this.publicPath = path.resolve(publicPath); 
    this.mimeTypes = {
      '.html': 'text/html',
      '.css': 'text/css',
      '.js': 'application/javascript',
      '.json': 'application/json',
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.gif': 'image/gif',
      '.svg': 'image/svg+xml'
    };
  }

  async serve(request, response) {
    const parsedUrl = url.parse(request.url);
    const pathname = parsedUrl.pathname;

    if (!pathname.startsWith('/static/')) return false;

    // 1. Sanitizar la ruta solicitada
    const relativePath = pathname.replace('/static/', '');
    
    // 2. Construir la ruta absoluta solicitada
    const requestedPath = path.resolve(this.publicPath, relativePath);

    // 🔒 SEGURIDAD CRÍTICA: ¿La ruta final sigue estando DENTRO de public?
    if (!requestedPath.startsWith(this.publicPath)) {
        console.warn(`🚨 Intento de Path Traversal detectado: ${requestedPath}`);
        return false; // O devolver 403 Forbidden
    }

    try {
      const stat = await fs.stat(requestedPath);
      if (!stat.isFile()) return false;

      const ext = path.extname(requestedPath).toLowerCase();
      const contentType = this.mimeTypes[ext] || 'application/octet-stream';

      response.writeHead(200, { 
          'Content-Type': contentType,
          // Tip Pro: Cachear estáticos por 1 día mejora la velocidad
          'Cache-Control': 'public, max-age=86400' 
      });
      
      createReadStream(requestedPath).pipe(response);
      return true;
    } catch (error) {
      return false;
    }
  }
}

module.exports = StaticServer;