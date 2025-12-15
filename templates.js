const fs = require('fs').promises;
const path = require('path');

class TemplateEngine {
  constructor(viewsPath = './views') {
    this.viewsPath = viewsPath;
    this.cache = new Map();
  }

  // --- NUEVO: Función de Seguridad XSS ---
  escapeHtml(unsafe) {
    if (typeof unsafe !== 'string') return unsafe;
    return unsafe
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  getValue(obj, path) {
    if (!obj) return undefined;
    return path.split('.').reduce((acc, part) => (acc && acc[part] !== undefined) ? acc[part] : undefined, obj);
  }

  async render(templateName, data = {}) {
    const templatePath = path.join(this.viewsPath, `${templateName}.html`);
    const layoutPath = path.join(this.viewsPath, 'layout.html');

    // TRUCO PRO: Si estamos en modo desarrollo, limpiamos caché para ver cambios al instante
    // En producción (process.env.NODE_ENV === 'production'), mantenemos el caché.
    if (process.env.NODE_ENV !== 'production') {
        this.cache.clear();
    }

    if (!this.cache.has(templatePath)) this.cache.set(templatePath, await fs.readFile(templatePath, 'utf8'));
    if (!this.cache.has(layoutPath)) this.cache.set(layoutPath, await fs.readFile(layoutPath, 'utf8'));

    // Renderizamos el contenido interno
    const contentTemplate = this.processTemplate(this.cache.get(templatePath), data);
    const layoutTemplate = this.cache.get(layoutPath);
    
    // Inyectamos en el layout
    // NOTA: Aquí NO escapamos contentTemplate porque ya contiene HTML válido que generamos nosotros
    const fullPage = layoutTemplate.replace('{{{content}}}', contentTemplate);
    
    // Procesamos el layout (para poner el usuario en el navbar, etc.)
    return this.processTemplate(fullPage, data);
  }

  processTemplate(template, data) {
    // 1. Bucles
    template = template.replace(/\{\{#each ([\w.]+)\}\}([\s\S]*?)\{\{\/each\}\}/g, (match, listName, content) => {
        const list = this.getValue(data, listName);
        if (!Array.isArray(list)) return '';
        return list.map(item => {
            return content.replace(/\{\{([\w.]+)\}\}/g, (m, key) => {
                const val = this.getValue(item, key);
                // ¡SEGURIDAD! Escapamos los valores dentro del bucle
                return val !== undefined ? this.escapeHtml(val) : '';
            });
        }).join('');
    });
// 2. Condicionales
    template = template.replace(/\{\{#if (!?)([\w.]+)\}\}([\s\S]*?)\{\{\/if\}\}/g, (match, operator, key, content) => {
        const val = this.getValue(data, key);
        
        // 1. Evaluamos si el valor existe y es verdadero (o un array con datos)
        let isTrue = (val && (!Array.isArray(val) || val.length > 0));
        
        // 2. Si el motor detectó un "!", invertimos la lógica (true se vuelve false, y viceversa)
        if (operator === '!') isTrue = !isTrue;

        // 3. Devolvemos el contenido o vacío según el resultado final
        return isTrue ? content : '';
    });

    // 3. Variables Simples
    template = template.replace(/\{\{([\w.]+)\}\}/g, (match, key) => {
        const val = this.getValue(data, key);
        // ¡SEGURIDAD! Escapamos las variables simples
        return val !== undefined ? this.escapeHtml(val) : '';
    });

    return template;
  }
}

module.exports = TemplateEngine;