import axios from 'axios';

// Backend API szolgáltatás kezelése
const BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000';

export const api = {
  // Requesting all projects
  getProjects: () => axios.get(`${BASE_URL}/projects`),
  
  // Requesting a specific project by ID
  getProject: (id) => axios.get(`${BASE_URL}/projects/${id}`),
  
  // Updating a project
  updateProject: (id, data) => axios.put(`${BASE_URL}/projects/${id}`, data)
};