const { exec } = require('child_process');
const fs = require('fs');
const path = require('path');

const zipPath = path.join(__dirname, 'extension.zip');

// Delete existing zip if it exists
if (fs.existsSync(zipPath)) {
  try {
    fs.unlinkSync(zipPath);
    console.log('Removed existing extension.zip');
  } catch (err) {
    console.error(`Error removing existing zip: ${err.message}`);
  }
}

let command = '';
if (process.platform === 'win32') {
  // Use PowerShell Compress-Archive
  command = `powershell -NoProfile -Command "Compress-Archive -Path extension/* -DestinationPath extension.zip -Force"`;
} else {
  // Use zip command on macOS/Linux
  command = `cd extension && zip -r ../extension.zip *`;
}

console.log('Packaging extension into extension.zip...');
exec(command, (error, stdout, stderr) => {
  if (error) {
    console.error(`Error packaging extension: ${error.message}`);
    process.exit(1);
  }
  if (stderr && !stderr.includes('Warning') && stderr.trim()) {
    console.warn(`Warnings/Errors: ${stderr}`);
  }
  if (stdout && stdout.trim()) {
    console.log(stdout);
  }
  
  if (fs.existsSync(zipPath)) {
    const stats = fs.statSync(zipPath);
    const sizeInKB = (stats.size / 1024).toFixed(2);
    console.log(`Successfully created extension.zip! ✅ (${sizeInKB} KB)`);
  } else {
    console.error('Failed to create extension.zip: File not found.');
    process.exit(1);
  }
});
