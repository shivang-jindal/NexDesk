// memory.js — AI Memory System
// Episodic + semantic memory with retrieval, consolidation
import db from './db.js';
import { embed, cosineSim } from './embeddings.js';
import { randomBytes } from 'node:crypto';

// Memory types
const MEMORY_TYPES = {
  episodic: { name: 'Episodic', description: 'Specific events and experiences', icon: 'clock' },
  semantic: { name: 'Semantic', description: 'Facts and concepts', icon: 'brain' },
  procedural: { name: 'Procedural', description: 'Skills and procedures', icon: 'cog' },
  working: { name: 'Working', description: 'Current context', icon: 'clipboard' },
};

// Memory importance levels
const IMPORTANCE = {
  low: { score: 1, ttl: 7 * 24 * 60 * 60 * 1000 }, // 1 week
  medium: { score: 5, ttl: 30 * 24 * 60 * 60 * 1000 }, // 1 month
  high: { score: 10, ttl: 365 * 24 * 60 * 60 * 1000 }, // 1 year
  permanent: { score: 100, ttl: null }, // Never expires
};

class MemorySystem {
  constructor() {
    this.consolidationQueue = [];
    this.initTables();
    // Start background workers
    this.startBackgroundWorkers();
  }

  startBackgroundWorkers() {
    // Consolidation worker
    const consolidation = setInterval(async () => {
      try {
        const users = db.prepare('SELECT DISTINCT user_id FROM memories WHERE consolidated = 0 AND importance >= 20').all();
        for (const { user_id } of users) {
          await this.consolidate(user_id, { strategy: 'summarize', maxMemories: 5 });
        }
      } catch (e) {
        console.error('[Memory] Consolidation error:', e);
      }
    }, 60 * 60 * 1000); // Every hour
    consolidation.unref?.();

    // Cleanup expired every 6 hours
    const cleanup = setInterval(async () => {
      try {
        await this.cleanupExpired();
      } catch (e) {
        console.error('[Memory] Cleanup error:', e);
      }
    }, 6 * 60 * 60 * 1000);
    cleanup.unref?.();
  }

  initTables() {
    db.exec(`
      CREATE TABLE IF NOT EXISTS memories (
        id TEXT PRIMARY KEY,
        user_id INTEGER,
        type TEXT NOT NULL, -- 'episodic', 'semantic', 'procedural', 'working'
        content TEXT NOT NULL,
        summary TEXT,
        embedding BLOB,
        importance INTEGER DEFAULT 5, -- 1-100
        tags TEXT DEFAULT '[]',
        source TEXT, -- 'chat', 'note', 'task', 'manual', 'auto'
        source_id TEXT,
        context TEXT, -- JSON context
        associations TEXT DEFAULT '[]', -- related memory IDs
        access_count INTEGER DEFAULT 0,
        last_accessed INTEGER,
        created_at INTEGER DEFAULT (strftime('%s','now')),
        updated_at INTEGER DEFAULT (strftime('%s','now')),
        expires_at INTEGER,
        consolidated INTEGER DEFAULT 0,
        consolidated_from TEXT -- IDs of memories consolidated into this
      );

      CREATE TABLE IF NOT EXISTS memory_links (
        id TEXT PRIMARY KEY,
        source_id TEXT NOT NULL,
        target_id TEXT NOT NULL,
        type TEXT NOT NULL, -- 'related', 'caused_by', 'part_of', 'example_of', 'contradicts'
        strength REAL DEFAULT 1.0,
        created_at INTEGER DEFAULT (strftime('%s','now')),
        FOREIGN KEY (source_id) REFERENCES memories(id) ON DELETE CASCADE,
        FOREIGN KEY (target_id) REFERENCES memories(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS memory_consolidation_log (
        id TEXT PRIMARY KEY,
        user_id INTEGER,
        consolidated_id TEXT,
        source_ids TEXT NOT NULL, -- JSON array
        strategy TEXT, -- 'merge', 'summarize', 'abstract'
        created_at INTEGER DEFAULT (strftime('%s','now'))
      );

      CREATE INDEX IF NOT EXISTS idx_memories_user ON memories(user_id);
      CREATE INDEX IF NOT EXISTS idx_memories_type ON memories(type);
      CREATE INDEX IF NOT EXISTS idx_memories_importance ON memories(importance);
      CREATE INDEX IF NOT EXISTS idx_memories_expires ON memories(expires_at);
      CREATE INDEX IF NOT EXISTS idx_memories_user_type ON memories(user_id, type);
      CREATE INDEX IF NOT EXISTS idx_memory_links_source ON memory_links(source_id);
      CREATE INDEX IF NOT EXISTS idx_memory_links_target ON memory_links(target_id);
    `);
  }

  // Memory CRUD
  async createMemory(userId, data) {
    const id = randomBytes(16).toString('hex');
    const importance = data.importance || 5;
    const importanceConfig = this.getImportanceConfig(importance);
    const expiresAt = importanceConfig.ttl ? Date.now() + importanceConfig.ttl : null;
    
    // Generate embedding
    const embedding = await embed(data.content);
    const embeddingBlob = Buffer.from(new Float32Array(embedding).buffer);
    
    db.prepare(`
      INSERT INTO memories (id, user_id, type, content, summary, embedding, importance, tags, source, source_id, context, associations, importance_config, expires_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    `).run(
      id, userId, data.type || 'episodic', data.content, data.summary || null,
      embeddingBlob, importance, JSON.stringify(data.tags || []),
      data.source || 'manual', data.source_id || null,
      JSON.stringify(data.context || {}), JSON.stringify(data.associations || []),
      JSON.stringify(importanceConfig), expiresAt
    );
    
    return { ...data, id, userId, importance, createdAt: Date.now(), updatedAt: Date.now(), expiresAt };
  }

  getImportanceConfig(importance) {
    if (importance >= 80) return IMPORTANCE.permanent;
    if (importance >= 20) return IMPORTANCE.high;
    if (importance >= 5) return IMPORTANCE.medium;
    return IMPORTANCE.low;
  }

  async getMemory(id) {
    const row = db.prepare('SELECT * FROM memories WHERE id = ?').get(id);
    if (!row) return null;
    
    return {
      ...row,
      tags: JSON.parse(row.tags || '[]'),
      context: JSON.parse(row.context || '{}'),
      associations: JSON.parse(row.associations || '[]'),
      importance_config: JSON.parse(row.importance_config || '{}'),
      embedding: row.embedding ? new Float32Array(row.embedding.buffer) : null,
    };
  }

  async updateMemory(id, data) {
    const updates = [], values = [];
    for (const [key, value] of Object.entries(data)) {
      if (key === 'id') continue;
      if (['tags', 'context', 'associations', 'importance_config'].includes(key)) {
        updates.push(`${key} = ?`);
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
    
    db.prepare(`UPDATE memories SET ${updates.join(', ')} WHERE id = ?`).run(...values);
    return this.getMemory(id);
  }

  async deleteMemory(id) {
    db.prepare('DELETE FROM memories WHERE id = ?').run(id);
  }

  // Semantic search
  async searchMemories(userId, query, options = {}) {
    const { type, limit = 20, minSimilarity = 0.3, importanceMin = 0 } = options;
    
    let sql = 'SELECT * FROM memories WHERE user_id = ?';
    const params = [userId];
    
    if (type) {
      sql += ' AND type = ?';
      params.push(type);
    }
    if (importanceMin > 0) {
      sql += ' AND importance >= ?';
      params.push(importanceMin);
    }
    // Exclude expired
    sql += ' AND (expires_at IS NULL OR expires_at > ?)';
    params.push(Date.now());
    
    sql += ' ORDER BY importance DESC, last_accessed DESC LIMIT ?';
    params.push(limit * 3); // Get more for semantic re-ranking
    
    const rows = db.prepare(sql).all(...params);
    const memories = rows.map(row => ({
      ...row,
      tags: JSON.parse(row.tags || '[]'),
      context: JSON.parse(row.context || '{}'),
      associations: JSON.parse(row.associations || '[]'),
      importance_config: JSON.parse(row.importance_config || '{}'),
      embedding: row.embedding ? new Float32Array(row.embedding.buffer) : null,
    }));
    
    // Semantic re-ranking
    if (query) {
      const qVec = await embed(query);
      const scored = memories.filter(m => m.embedding).map(m => ({
        ...m,
        similarity: cosineSim(qVec, m.embedding),
      }));
      
      scored.sort((a, b) => b.similarity - a.similarity);
      return scored.filter(m => m.similarity >= minSimilarity).slice(0, limit);
    }
    
    return memories.slice(0, limit);
  }

  // Get related memories (graph traversal)
  async getRelated(memoryId, depth = 2, maxNodes = 50) {
    const visited = new Set();
    const nodes = new Map();
    const edges = [];
    
    async function traverse(currentId, currentDepth) {
      if (currentDepth > depth || visited.has(currentId) || nodes.size >= maxNodes) return;
      visited.add(currentId);
      
      const memory = await this.getMemory(currentId);
      if (memory) nodes.set(currentId, memory);
      
      // Get associations
      const assocIds = memory.associations || [];
      for (const assocId of assocIds) {
        if (!visited.has(assocId) && nodes.size < maxNodes) {
          edges.push({ source: currentId, target: assocId, type: 'associated' });
          await traverse(assocId, currentDepth + 1);
        }
      }
      
      // Get explicit links
      const links = db.prepare(`
        SELECT * FROM memory_links WHERE source_id = ? OR target_id = ?
      `).all(currentId, currentId);
      
      for (const link of links) {
        const otherId = link.source_id === currentId ? link.target_id : link.source_id;
        if (!visited.has(otherId) && nodes.size < maxNodes) {
          edges.push({ 
            source: link.source_id, 
            target: link.target_id, 
            type: link.type,
            strength: link.strength,
          });
          await traverse(otherId, currentDepth + 1);
        }
      }
    }
    
    await traverse(memoryId, 0);
    return { nodes: Array.from(nodes.values()), edges };
  }

  // Consolidation - merge related memories
  async consolidate(userId, options = {}) {
    const { strategy = 'summarize', maxMemories = 10, minSimilarity = 0.7 } = options;
    
    // Get recent high-importance memories
    const memories = db.prepare(`
      SELECT * FROM memories 
      WHERE user_id = ? AND consolidated = 0 AND importance >= 20
      AND (expires_at IS NULL OR expires_at > ?)
      ORDER BY importance DESC, created_at DESC
      LIMIT ?
    `).all(userId, Date.now(), maxMemories * 5);
    
    const candidates = memories.map(row => ({
      ...row,
      tags: JSON.parse(row.tags || '[]'),
      context: JSON.parse(row.context || '{}'),
      associations: JSON.parse(row.associations || '[]'),
      embedding: row.embedding ? new Float32Array(row.embedding.buffer) : null,
    }));
    
    // Find clusters of similar memories
    const clusters = [];
    const used = new Set();
    
    for (const mem of candidates) {
      if (used.has(mem.id)) continue;
      if (!mem.embedding) continue;
      
      const cluster = [mem];
      used.add(mem.id);
      
      for (const other of candidates) {
        if (used.has(other.id) || other.id === mem.id) continue;
        if (!other.embedding) continue;
        
        const sim = cosineSim(mem.embedding, other.embedding);
        if (sim >= minSimilarity) {
          cluster.push(other);
          used.add(other.id);
        }
      }
      
      if (cluster.length > 1) {
        clusters.push(cluster);
      }
    }
    
    // Consolidate each cluster
    const results = [];
    for (const cluster of clusters) {
      const consolidated = await this.consolidateCluster(userId, cluster, strategy);
      results.push(consolidated);
    }
    
    return results;
  }

  async consolidateCluster(userId, cluster, strategy) {
    // Use Rhode to create consolidated memory
    const { createRhode } = await import('./rhode.js');
    const rhode = await createRhode();
    
    const contents = cluster.map(m => m.content).join('\n\n---\n\n');
    let prompt;
    
    switch (strategy) {
      case 'merge':
        prompt = `Merge these related memories into a single coherent memory, preserving all important details:\n\n${contents}`;
        break;
      case 'summarize':
        prompt = `Create a concise summary of these related memories, capturing the key points:\n\n${contents}`;
        break;
      case 'abstract':
        prompt = `Extract the abstract concepts and patterns from these memories:\n\n${contents}`;
        break;
      default:
        prompt = `Consolidate these memories:\n\n${contents}`;
    }
    
    const { content } = await rhode.chat(prompt);
    
    // Create consolidated memory
    const importance = Math.max(...cluster.map(m => m.importance));
    const tags = [...new Set(cluster.flatMap(m => m.tags))];
    const sourceIds = cluster.map(m => m.id);
    
    const consolidated = await this.createMemory(userId, {
      type: cluster[0].type,
      content,
      summary: `Consolidated from ${cluster.length} memories (${strategy})`,
      importance,
      tags,
      source: 'consolidation',
      context: { strategy, sourceCount: cluster.length },
      associations: sourceIds,
    });
    
    // Mark source memories as consolidated
    for (const mem of cluster) {
      await this.updateMemory(mem.id, { consolidated: 1 });
    }
    
    // Log consolidation
    db.prepare(`
      INSERT INTO memory_consolidation_log (id, user_id, consolidated_id, source_ids, strategy)
      VALUES (?,?,?,?,?)
    `).run(randomBytes(16).toString('hex'), userId, consolidated.id, JSON.stringify(sourceIds), strategy);
    
    return consolidated;
  }

  // Link memories
  async linkMemories(sourceId, targetId, type = 'related', strength = 1.0) {
    const id = randomBytes(16).toString('hex');
    db.prepare(`
      INSERT INTO memory_links (id, source_id, target_id, type, strength)
      VALUES (?,?,?,?,?)
    `).run(id, sourceId, targetId, type, strength);
    
    // Update associations
    const source = await this.getMemory(sourceId);
    const target = await this.getMemory(targetId);
    
    if (source && !source.associations.includes(targetId)) {
      await this.updateMemory(sourceId, { associations: [...source.associations, targetId] });
    }
    if (target && !target.associations.includes(sourceId)) {
      await this.updateMemory(targetId, { associations: [...target.associations, sourceId] });
    }
    
    return { id, sourceId, targetId, type, strength };
  }

  // Working memory (short-term context)
  async setWorkingMemory(userId, key, value, ttl = 3600000) {
    const id = `wm:${userId}:${key}`;
    const expiresAt = Date.now() + ttl;
    
    db.prepare(`
      INSERT OR REPLACE INTO memories (id, user_id, type, content, importance, expires_at, source)
      VALUES (?,?,?,?,?,?,?)
    `).run(id, userId, 'working', JSON.stringify(value), 100, Date.now() + ttl, 'working_memory');
    
    return { key, value };
  }

  async getWorkingMemory(userId, key) {
    const id = `wm:${userId}:${key}`;
    const row = db.prepare('SELECT * FROM memories WHERE id = ? AND expires_at > ?').get(id, Date.now());
    if (!row) return null;
    return JSON.parse(row.content);
  }

  async clearWorkingMemory(userId) {
    db.prepare("DELETE FROM memories WHERE user_id = ? AND type = 'working'").run(userId);
  }

  // Access tracking
  async recordAccess(memoryId) {
    db.prepare('UPDATE memories SET access_count = access_count + 1, last_accessed = ? WHERE id = ?')
      .run(Date.now(), memoryId);
  }

  // Decay and cleanup
  async decayMemories(userId) {
    // Reduce importance of old, unaccessed memories
    const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000; // 30 days
    db.prepare(`
      UPDATE memories 
      SET importance = CASE 
        WHEN importance > 10 THEN importance - 1
        ELSE importance
      END
      WHERE user_id = ? AND last_accessed < ? AND importance > 5 AND type != 'working'
    `).run(userId, cutoff);
  }

  // Cleanup expired
  async cleanupExpired() {
    db.prepare('DELETE FROM memories WHERE expires_at IS NOT NULL AND expires_at < ?').run(Date.now());
  }

  // Stats
  async getStats(userId) {
    const total = db.prepare('SELECT COUNT(*) c FROM memories WHERE user_id = ?').get(userId).c;
    const byType = db.prepare('SELECT type, COUNT(*) c FROM memories WHERE user_id = ? GROUP BY type').all(userId);
    const workingCount = db.prepare("SELECT COUNT(*) c FROM memories WHERE user_id = ? AND type = 'working'").get(userId).c;
    const avgImportance = db.prepare('SELECT AVG(importance) avg FROM memories WHERE user_id = ?').get(userId).avg || 0;
    
    return { total, byType, workingCount, avgImportance };
  }
}

const memorySystem = new MemorySystem();

export { MEMORY_TYPES, IMPORTANCE };
export default memorySystem;