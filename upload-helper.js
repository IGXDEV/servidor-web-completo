const fs = require('fs').promises;
const path = require('path');

/**
 * Parsea una petición multipart/form-data y guarda los archivos en disco.
 * @param {object} req - Objeto request de Node.js
 * @param {string} uploadDir - Directorio donde guardar las imágenes
 * @returns {Promise<object>} - Campos de texto y nombres de archivos guardados
 */
function handleUpload(req, uploadDir) {
    return new Promise((resolve, reject) => {
        const contentType = req.headers['content-type'];
        if (!contentType || !contentType.includes('multipart/form-data')) {
            return reject(new Error('Content-Type inválido. Se espera multipart/form-data'));
        }
        
        const boundary = '--' + contentType.split('boundary=')[1];
        let bodyBuffer = [];

        req.on('data', (chunk) => bodyBuffer.push(chunk));
        
        req.on('end', async () => {
            try {
                const buffer = Buffer.concat(bodyBuffer);
                // IMPORTANTE: Usamos 'latin1' para manipular los datos como string sin corromper los bytes binarios de las imágenes
                const rawData = buffer.toString('latin1'); 
                const parts = rawData.split(boundary).slice(1, -1);
                const result = { fields: {}, files: [] };

                for (const part of parts) {
                    // Separamos headers del contenido (doble salto de línea) y quitamos el salto final del boundary
                    const [rawHeaders, rawBody] = part.split('\r\n\r\n');
                    const content = rawBody.substring(0, rawBody.lastIndexOf('\r\n')); 

                    const nameMatch = rawHeaders.match(/name="([^"]+)"/);
                    const filenameMatch = rawHeaders.match(/filename="([^"]+)"/);

                    if (filenameMatch) {
                        const filename = filenameMatch[1];
                        const fieldName = nameMatch[1];
                        const safeName = Date.now() + '_' + filename.replace(/\s/g, '_');
                        
                        // Revertimos de string latin1 a Buffer puro para guardar el binario intacto
                        const fileBuffer = Buffer.from(content, 'latin1');
                        
                        await fs.writeFile(path.join(uploadDir, safeName), fileBuffer);
                        result.files.push({ field: fieldName, filename: safeName, original: filename });
                    } else if (nameMatch) {
                        result.fields[nameMatch[1]] = content;
                    }
                }
                
                resolve(result);
            } catch (err) {
                reject(err);
            }
        });

        req.on('error', (err) => reject(err));
    });
}

module.exports = { handleUpload };