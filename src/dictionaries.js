// Keyword dictionaries used by the rule-based extractor.
// Kept in one place so they are easy to extend and explain.

const SKILLS = [
  'javascript', 'typescript', 'node.js', 'express', 'react', 'react native', 'next.js', 'vue', 'angular',
  'html', 'css', 'tailwind', 'redux', 'graphql', 'rest api', 'api', 'microservices',
  'python', 'django', 'flask', 'fastapi', 'java', 'spring', 'kotlin', 'swift', 'go', 'golang', 'rust',
  'c', 'c++', 'c#', 'ruby on rails', 'php', 'haskell',
  'mongodb', 'mysql', 'postgresql', 'sql', 'redis', 'kafka', 'firebase', 'supabase', 'elasticsearch',
  'aws', 'gcp', 'azure', 'docker', 'kubernetes', 'ci/cd', 'git', 'linux', 'nginx',
  'machine learning', 'deep learning', 'pytorch', 'tensorflow', 'nlp', 'llm', 'generative ai', 'computer vision',
  'data engineering', 'data analysis', 'pandas', 'excel', 'power bi', 'tableau',
  'android', 'ios', 'flutter', 'electron',
  'embedded', 'iot', 'arduino', 'matlab', 'power electronics', 'electrical engineering', 'battery systems', 'plc',
  'figma', 'design', 'customer support', 'crm', 'communication', 'open source', 'testing', 'jest'
];

// aliases → canonical skill
const SKILL_ALIASES = {
  'nodejs': 'node.js', 'node js': 'node.js', 'node': 'node.js', 'expressjs': 'express', 'express.js': 'express',
  'reactjs': 'react', 'react.js': 'react', 'nextjs': 'next.js', 'vuejs': 'vue', 'js': 'javascript', 'ts': 'typescript',
  'postgres': 'postgresql', 'mongo': 'mongodb', 'k8s': 'kubernetes', 'ml': 'machine learning', 'genai': 'generative ai',
  'rest apis': 'rest api', 'restful': 'rest api', 'golang': 'go'
};

const SECTORS = [
  'fintech', 'payments', 'investing', 'edtech', 'healthtech', 'wellness', 'ecommerce', 'quick commerce',
  'd2c', 'logistics', 'mobility', 'ev', 'electric vehicles', 'climate', 'hardware', 'wearables', 'iot',
  'devtools', 'api', 'b2b saas', 'saas', 'ai', 'generative ai', 'data', 'media', 'audio', 'gaming', 'consumer',
  'customer support', 'crm', 'open source', 'social commerce', 'food delivery', 'indic languages'
];

const CITIES = [
  'Bengaluru', 'Bangalore', 'Mumbai', 'Delhi', 'New Delhi', 'Gurugram', 'Gurgaon', 'Noida', 'Hyderabad', 'Chennai',
  'Pune', 'Kolkata', 'Ahmedabad', 'Jaipur', 'Haldia', 'Remote'
];
const CITY_ALIASES = { bangalore: 'Bengaluru', gurgaon: 'Gurugram', 'new delhi': 'New Delhi' };

const EDU_KEYWORDS = /(university|institute|college|iit\b|nit\b|iiit|bits|school of|academy|polytechnic)/i;
const DEGREE_RE = /\b(b\.?\s?tech|b\.?\s?e\.?|m\.?\s?tech|b\.?\s?sc|m\.?\s?sc|bca|mca|mba|bachelor[^,\n]*|master[^,\n]*|ph\.?d|diploma)\b/i;

module.exports = { SKILLS, SKILL_ALIASES, SECTORS, CITIES, CITY_ALIASES, EDU_KEYWORDS, DEGREE_RE };
