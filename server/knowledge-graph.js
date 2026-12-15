// knowledge-graph.js — Knowledge Graph System
// Entities, relationships, graph queries, visual exploration
import db from './db.js';
import { embed, cosineSim } from './embeddings.js';
import { randomBytes } from 'node:crypto';

// Entity types
const ENTITY_TYPES = {
  person: { name: 'Person', color: '#3b82f6', icon: 'user' },
  organization: { name: 'Organization', color: '#10b981', icon: 'building' },
  project: { name: 'Project', color: '#8b5cf6', icon: 'folder' },
  task: { name: 'Task', color: '#f59e0b', icon: 'check-square' },
  note: { name: 'Note', color: '#ec4899', icon: 'file-text' },
  concept: { name: 'Concept', color: '#6366f1', icon: 'lightbulb' },
  document: { name: 'Document', color: '#14b8a6', icon: 'file' },
  event: { name: 'Event', color: '#ef4444', icon: 'calendar' },
  location: { name: 'Location', color: '#f97316', icon: 'map-pin' },
  technology: { name: 'Technology', color: '#84cc16', icon: 'cpu' },
};

// Relationship types
const RELATIONSHIP_TYPES = {
  works_for: { name: 'Works For', inverse: 'employs', directed: true },
  employs: { name: 'Employs', inverse: 'works_for', directed: true },
  manages: { name: 'Manages', inverse: 'managed_by', directed: true },
  managed_by: { name: 'Managed By', inverse: 'manages', directed: true },
  collaborates_with: { name: 'Collaborates With', inverse: 'collaborates_with', directed: false },
  knows: { name: 'Knows', inverse: 'known_by', directed: true },
  known_by: { name: 'Known By', inverse: 'knows', directed: true },
  part_of: { name: 'Part Of', inverse: 'contains', directed: true },
  contains: { name: 'Contains', inverse: 'part_of', directed: true },
  depends_on: { name: 'Depends On', inverse: 'required_by', directed: true },
  required_by: { name: 'Required By', inverse: 'depends_on', directed: true },
  created_by: { name: 'Created By', inverse: 'created', directed: true },
  created: { name: 'Created', inverse: 'created_by', directed: true },
  references: { name: 'References', inverse: 'referenced_by', directed: true },
  referenced_by: { name: 'Referenced By', inverse: 'references', directed: true },
  tagged_with: { name: 'Tagged With', inverse: 'tags', directed: true },
  tags: { name: 'Tags', inverse: 'tagged_with', directed: true },
  located_at: { name: 'Located At', inverse: 'location_of', directed: true },
  location_of: { name: 'Location Of', inverse: 'located_at', directed: true },
  occurred_at: { name: 'Occurred At', inverse: 'time_of', directed: true },
  time_of: { name: 'Time Of', inverse: 'occurred_at', directed: true },
  uses: { name: 'Uses', inverse: 'used_by', directed: true },
  used_by: { name: 'Used By', inverse: 'uses', directed: true },
  related_to: { name: 'Related To', inverse: 'related_to', directed: false },
};

class KnowledgeGraph {
  constructor() {
    this.entityCache = new Map();
    this.relationshipCache = new Map();
  }

  // Initialize database tables
  static initTables() {
    db.exec(`
      CREATE TABLE IF NOT EXISTS kg_entities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        name TEXT NOT NULL,
        description TEXT,
        properties TEXT DEFAULT '{}',
        embedding BLOB,
        source_type TEXT, -- 'manual', 'auto_extracted', 'imported'
        source_id TEXT,
        created_at INTEGER DEFAULT (strftime('%s','now')),
        updated_at INTEGER DEFAULT (strftime('%s','now'))
      );

      CREATE TABLE IF NOT EXISTS kg_relationships (
        id TEXT PRIMARY KEY,
        source_id TEXT NOT NULL,
        target_id TEXT NOT NULL,
        type TEXT NOT NULL,
        properties TEXT DEFAULT '{}',
        weight REAL DEFAULT 1.0,
        confidence REAL DEFAULT 1.0,
        source_type TEXT, -- 'manual', 'auto_extracted', 'inferred'
        created_at INTEGER DEFAULT (strftime('%s','now')),
        FOREIGN KEY (source_id) REFERENCES kg_entities(id) ON DELETE CASCADE,
        FOREIGN KEY (target_id) REFERENCES kg_entities(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS kg_observations (
        id TEXT PRIMARY KEY,
        entity_id TEXT NOT NULL,
        content TEXT NOT NULL,
        embedding BLOB,
        source_type TEXT, -- 'note', 'chat', 'document', 'manual'
        source_id TEXT,
        created_at INTEGER DEFAULT (strftime('%s','now')),
        FOREIGN KEY (entity_id) REFERENCES kg_entities(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_kg_entities_type ON kg_entities(type);
      CREATE INDEX IF NOT EXISTS idx_kg_entities_name ON kg_entities(name);
      CREATE INDEX IF NOT EXISTS idx_kg_relationships_source ON kg_relationships(source_id);
      CREATE INDEX IF NOT EXISTS idx_kg_relationships_target ON kg_relationships(target_id);
      CREATE INDEX IF NOT EXISTS idx_kg_relationships_type ON kg_relationships(type);
      CREATE INDEX IF NOT EXISTS idx_kg_observations_entity ON kg_observations(entity_id);
    `);
  }

  // Entity CRUD
  async createEntity(data) {
    const id = randomBytes(16).toString('hex');
    const embedding = data.description ? await embed(data.description) : null;
    const embeddingBlob = embedding ? Buffer.from(new Float32Array(embedding).buffer) : null;

    db.prepare(`
      INSERT INTO kg_entities (id, type, name, description, properties, embedding, source_type, source_id, created_at, updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?)
    `).run(
      id, data.type, data.name, data.description || '', 
      JSON.stringify(data.properties || {}), embeddingBlob,
      data.source_type || 'manual', data.source_id || null,
      Date.now(), Date.now()
    );

    const entity = { ...data, id, createdAt: Date.now(), updatedAt: Date.now() };
    this.entityCache.set(id, entity);
    return entity;
  }

  async getEntity(id) {
    if (this.entityCache.has(id)) return this.entityCache.get(id);
    
    const row = db.prepare('SELECT * FROM kg_entities WHERE id = ?').get(id);
    if (!row) return null;
    
    const entity = {
      ...row,
      properties: JSON.parse(row.properties || '{}'),
      embedding: row.embedding ? new Float32Array(row.embedding.buffer) : null,
    };
    
    this.entityCache.set(id, entity);
    return entity;
  }

  async updateEntity(id, data) {
    const updates = [];
    const values = [];
    
    for (const [key, value] of Object.entries(data)) {
      if (key === 'id') continue;
      if (key === 'properties') {
        updates.push('properties = ?');
        values.push(JSON.stringify(value));
      } else if (key === 'embedding') {
        updates.push('embedding = ?');
        values.push(value ? Buffer.from(new Float32Array(value).buffer) : null);
      } else {
        updates.push(`${key} = ?`);
        values.push(value);
      }
    }
    
    updates.push('updated_at = ?');
    values.push(Date.now());
    values.push(id);
    
    db.prepare(`UPDATE kg_entities SET ${updates.join(', ')} WHERE id = ?`).run(...values);
    this.entityCache.delete(id);
    return this.getEntity(id);
  }

  async deleteEntity(id) {
    db.prepare('DELETE FROM kg_entities WHERE id = ?').run(id);
    this.entityCache.delete(id);
  }

  async searchEntities(query, options = {}) {
    const { type, limit = 50, semantic = true } = options;
    
    let sql = 'SELECT * FROM kg_entities WHERE 1=1';
    const params = [];
    
    if (type) {
      sql += ' AND type = ?';
      params.push(type);
    }
    
    if (query) {
      sql += ' AND (name LIKE ? OR description LIKE ?)';
      const q = `%${query}%`;
      params.push(q, q);
    }
    
    sql += ' ORDER BY updated_at DESC LIMIT ?';
    params.push(limit);
    
    const rows = db.prepare(sql).all(...params);
    
    // If semantic search enabled and we have embeddings
    if (semantic && query) {
      const qVec = await embed(query);
      const entities = rows.map(row => ({
        ...row,
        properties: JSON.parse(row.properties || '{}'),
        embedding: row.embedding ? new Float32Array(row.embedding.buffer) : null,
      }));
      
      // Re-rank by semantic similarity
      const scored = entities.filter(e => e.embedding).map(e => ({
        ...e,
        similarity: cosineSim(qVec, e.embedding),
      }));
      
      scored.sort((a, b) => b.similarity - a.similarity);
      return scored.slice(0, limit);
    }
    
    return rows.map(row => ({
      ...row,
      properties: JSON.parse(row.properties || '{}'),
    }));
  }

  async listEntities(options = {}) {
    const { type, limit = 100, offset = 0 } = options;
    
    let sql = 'SELECT * FROM kg_entities WHERE 1=1';
    const params = [];
    
    if (type) {
      sql += ' AND type = ?';
      params.push(type);
    }
    
    sql += ' ORDER BY updated_at DESC LIMIT ? OFFSET ?';
    params.push(limit, offset);
    
    const rows = db.prepare(sql).all(...params);
    return rows.map(row => ({
      ...row,
      properties: JSON.parse(row.properties || '{}'),
    }));
  }

  // Relationship CRUD
  async createRelationship(data) {
    const id = randomBytes(16).toString('hex');
    
    db.prepare(`
      INSERT INTO kg_relationships (id, source_id, target_id, type, properties, weight, confidence, source_type, created_at)
      VALUES (?,?,?,?,?,?,?,?,?)
    `).run(
      id, data.sourceId, data.targetId, data.type,
      JSON.stringify(data.properties || {}),
      data.weight || 1.0, data.confidence || 1.0,
      data.source_type || 'manual', Date.now()
    );
    
    return { ...data, id, createdAt: Date.now() };
  }

  async getRelationships(entityId, options = {}) {
    const { direction = 'both', type, limit = 100 } = options;
    
    let sql = '';
    const params = [entityId];
    
    if (direction === 'outgoing' || direction === 'both') {
      sql += `SELECT r.*, e.name as target_name, e.type as target_type, 'outgoing' as direction
              FROM kg_relationships r
              JOIN kg_entities e ON r.target_id = e.id
              WHERE r.source_id = ?`;
    }
    
    if (direction === 'incoming' || direction === 'both') {
      if (sql) sql += ' UNION ALL ';
      sql += `SELECT r.*, e.name as source_name, e.type as source_type, 'incoming' as direction
              FROM kg_relationships r
              JOIN kg_entities e ON r.source_id = e.id
              WHERE r.target_id = ?`;
      params.push(entityId);
    }
    
    if (type) {
      sql += ' AND r.type = ?';
      params.push(type);
    }
    
    sql += ' LIMIT ?';
    params.push(limit);
    
    const rows = db.prepare(sql).all(...params);
    return rows.map(row => ({
      ...row,
      properties: JSON.parse(row.properties || '{}'),
    }));
  }

  async deleteRelationship(id) {
    db.prepare('DELETE FROM kg_relationships WHERE id = ?').run(id);
  }

  // Graph traversal
  async getNeighbors(entityId, depth = 1, options = {}) {
    const { maxNodes = 100, relationshipTypes } = options;
    const visited = new Set();
    const nodes = new Map();
    const edges = [];
    
    async function traverse(currentId, currentDepth) {
      if (currentDepth > depth || visited.has(currentId) || nodes.size >= maxNodes) return;
      visited.add(currentId);
      
      const entity = await this.getEntity(currentId);
      if (entity) nodes.set(currentId, entity);
      
      const relationships = await this.getRelationships(currentId, { 
        relationshipTypes, 
        limit: maxNodes 
      });
      
      for (const rel of relationships) {
        edges.push({
          id: rel.id,
          source: rel.source_id,
          target: rel.target_id,
          type: rel.type,
          properties: rel.properties,
          weight: rel.weight,
        });
        
        const nextId = rel.direction === 'outgoing' ? rel.target_id : rel.source_id;
        if (!visited.has(nextId)) {
          await traverse(nextId, currentDepth + 1);
        }
      }
    }
    
    await traverse(entityId, 0);
    return { nodes: Array.from(nodes.values()), edges };
  }

  async findPath(sourceId, targetId, maxDepth = 4) {
    // BFS for shortest path
    const queue = [[sourceId]];
    const visited = new Set([sourceId]);
    const parent = new Map();
    
    while (queue.length > 0) {
      const path = queue.shift();
      const current = path[path.length - 1];
      
      if (current === targetId) return path;
      
      if (path.length >= maxDepth) continue;
      
      const relationships = await this.getRelationships(current, { direction: 'outgoing' });
      for (const rel of relationships) {
        if (!visited.has(rel.target_id)) {
          visited.add(rel.target_id);
          parent.set(rel.target_id, current);
          queue.push([...path, rel.target_id]);
        }
      }
    }
    
    return null;
  }

  // Observations (for entity memory)
  async addObservation(entityId, content, options = {}) {
    const id = randomBytes(16).toString('hex');
    const embedding = await embed(content);
    const embeddingBlob = Buffer.from(new Float32Array(embedding).buffer);
    
    db.prepare(`
      INSERT INTO kg_observations (id, entity_id, content, embedding, source_type, source_id, created_at)
      VALUES (?,?,?,?,?,?,?)
    `).run(id, entityId, content, embeddingBlob, options.source_type || 'manual', options.source_id || null, Date.now());
    
    return { id, entityId, content, ...options, createdAt: Date.now() };
  }

  async getObservations(entityId, options = {}) {
    const { limit = 50, semantic = false, query } = options;
    
    let sql = 'SELECT * FROM kg_observations WHERE entity_id = ?';
    const params = [entityId];
    
    if (semantic && query) {
      const qVec = await embed(query);
      const rows = db.prepare(sql + ' ORDER BY created_at DESC LIMIT ?').all(...params, limit * 3);
      
      const scored = rows.map(row => ({
        ...row,
        embedding: row.embedding ? new Float32Array(row.embedding.buffer) : null,
      })).filter(r => r.embedding).map(r => ({
        ...r,
        similarity: cosineSim(qVec, r.embedding),
      }));
      
      scored.sort((a, b) => b.similarity - a.similarity);
      return scored.slice(0, limit).map(({ embedding, ...r }) => r);
    }
    
    sql += ' ORDER BY created_at DESC LIMIT ?';
    params.push(limit);
    return db.prepare(sql).all(...params);
  }

  // Auto-extraction from text
  async extractEntitiesFromText(text, sourceType = 'note', sourceId = null) {
    // Use Rhode to extract entities
    const { createRhode } = await import('./rhode.js');
    const rhode = await createRhode();
    
    const prompt = `Extract entities and relationships from this text. Return JSON with:
    {
      entities: [{ name, type, description, properties }],
      relationships: [{ source, target, type, description }]
    }
    Types: ${Object.keys(ENTITY_TYPES).join(', ')}
    Relationships: ${Object.keys(RELATIONSHIP_TYPES).join(', ')}
    
    Text: ${text}`;
    
    const { content } = await rhode.chat(prompt);
    
    try {
      const extracted = JSON.parse(content);
      const results = { entities: [], relationships: [] };
      
      // Create entities
      for (const entity of extracted.entities || []) {
        const existing = await this.searchEntities(entity.name, { limit: 1 });
        let entityId;
        
        if (existing.length > 0 && existing[0].similarity > 0.9) {
          entityId = existing[0].id;
          await this.updateEntity(entityId, { 
            description: entity.description,
            properties: entity.properties,
          });
        } else {
          const created = await this.createEntity({
            ...entity,
            source_type: sourceType,
            source_id: sourceId,
          });
          entityId = created.id;
        }
        
        results.entities.push({ ...entity, id: entityId });
      }
      
      // Create relationships
      for (const rel of extracted.relationships || []) {
        const sourceEntities = await this.searchEntities(rel.source, { limit: 1 });
        const targetEntities = await this.searchEntities(rel.target, { limit: 1 });
        
        if (sourceEntities.length > 0 && targetEntities.length > 0) {
          await this.createRelationship({
            sourceId: sourceEntities[0].id,
            targetId: targetEntities[0].id,
            type: rel.type,
            properties: { description: rel.description },
            source_type: 'auto_extracted',
          });
        }
      }
      
      return results;
    } catch (e) {
      console.error('[KG] Extraction failed:', e);
      return { entities: [], relationships: [] };
    }
  }

  // Stats
  async getStats() {
    const entityCount = db.prepare('SELECT COUNT(*) c FROM kg_entities').get().c;
    const relationshipCount = db.prepare('SELECT COUNT(*) c FROM kg_relationships').get().c;
    const observationCount = db.prepare('SELECT COUNT(*) c FROM kg_observations').get().c;
    
    const byType = db.prepare('SELECT type, COUNT(*) c FROM kg_entities GROUP BY type').all();
    const byRelType = db.prepare('SELECT type, COUNT(*) c FROM kg_relationships GROUP BY type').all();
    
    return { entityCount, relationshipCount, observationCount, byType, byRelType };
  }
}

// Initialize tables
KnowledgeGraph.initTables();

export const knowledgeGraph = new KnowledgeGraph();
export { ENTITY_TYPES, RELATIONSHIP_TYPES };
export default knowledgeGraph;