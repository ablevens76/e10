import { FileType } from '../types';

export const generateSyntheticData = (type: FileType, sizeBytes: number, palindromeInject: number = 0): string => {
  let result = '';
  const chars = type === FileType.DNA ? 'ATCG' : 
                type === FileType.BINARY ? '01' : 
                'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 ';

  // Optimization for large strings
  const chunkSize = 1000;
  const chunks = Math.ceil(sizeBytes / chunkSize);

  for (let i = 0; i < chunks; i++) {
    let chunk = '';
    const currentChunkSize = Math.min(chunkSize, sizeBytes - (i * chunkSize));

    // Random generation
    for (let j = 0; j < currentChunkSize; j++) {
      chunk += chars.charAt(Math.floor(Math.random() * chars.length));
    }

    // Palindrome Injection
    if (palindromeInject > 0 && Math.random() < palindromeInject) {
      const len = Math.floor(Math.random() * (currentChunkSize / 2));
      if (len > 4) {
        const sub = chunk.substring(0, len);
        const rev = sub.split('').reverse().join('');
        chunk = sub + rev + chunk.substring(len * 2);
      }
    }
    
    result += chunk;
  }

  // Ensure exact length (rough trim)
  return result.substring(0, sizeBytes);
};
