import React from 'react';
import {
  Folder,
  File,
  Image,
  Video,
  Music,
  Archive,
  FileText,
  Palette,
  Code,
  Database,
  Settings,
  Terminal,
  Zap,
  BookOpen,
  Wrench,
  Sparkles,
} from 'lucide-react';
import { DisplayItem } from './MentionPopover';

interface FileIconProps {
  item: DisplayItem;
}

interface IconInfo {
  Icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>;
  color: string;
}

export const getItemIcon = (item: DisplayItem): IconInfo => {
  switch (item.itemType) {
    case 'Builtin':
      return { Icon: Zap, color: '#573bf6' };
    case 'Recipe':
      return { Icon: BookOpen, color: '#482bee' };
    case 'Skill':
      return { Icon: Sparkles, color: '#735cf6' };
    case 'Agent':
      return { Icon: Terminal, color: '#ff5e1a' };
    case 'Directory':
      return { Icon: Folder, color: '#ff5e1a' };
    default: {
      const ext = item.name.split('.').pop()?.toLowerCase() || '';

      // Image files
      if (['png', 'jpg', 'jpeg', 'gif', 'svg', 'ico', 'webp', 'bmp', 'tiff', 'tif'].includes(ext)) {
        return { Icon: Image, color: '#735cf6' };
      }

      // Video files
      if (['mp4', 'mov', 'avi', 'mkv', 'webm', 'flv', 'wmv'].includes(ext)) {
        return { Icon: Video, color: '#ff7134' };
      }

      // Audio files
      if (['mp3', 'wav', 'flac', 'aac', 'ogg', 'm4a'].includes(ext)) {
        return { Icon: Music, color: '#ff5e1a' };
      }

      // Archive/compressed files
      if (['zip', 'tar', 'gz', 'rar', '7z', 'bz2'].includes(ext)) {
        return { Icon: Archive, color: '#767676' };
      }

      // PDF files
      if (ext === 'pdf') {
        return { Icon: FileText, color: '#ff5e1a' };
      }

      // Design files
      if (['ai', 'eps', 'sketch', 'fig', 'xd', 'psd'].includes(ext)) {
        return { Icon: Palette, color: '#ff7235' };
      }

      // JavaScript/TypeScript files
      if (['js', 'jsx', 'ts', 'tsx', 'mjs', 'cjs'].includes(ext)) {
        return { Icon: Code, color: '#ff5e1a' };
      }

      // Python files
      if (['py', 'pyw', 'pyc'].includes(ext)) {
        return { Icon: Code, color: '#573bf6' };
      }

      // HTML files
      if (['html', 'htm', 'xhtml'].includes(ext)) {
        return { Icon: Code, color: '#ff5e1a' };
      }

      // CSS files
      if (['css', 'scss', 'sass', 'less', 'stylus'].includes(ext)) {
        return { Icon: Code, color: '#4020f9' };
      }

      // JSON/Data files
      if (['json', 'xml', 'yaml', 'yml', 'toml', 'csv'].includes(ext)) {
        return { Icon: FileText, color: '#482bee' };
      }

      // Markdown files
      if (['md', 'markdown', 'mdx'].includes(ext)) {
        return { Icon: FileText, color: '#7762f2' };
      }

      // Database files
      if (['sql', 'db', 'sqlite', 'sqlite3'].includes(ext)) {
        return { Icon: Database, color: '#4121f8' };
      }

      // Configuration files
      if (
        [
          'env',
          'ini',
          'cfg',
          'conf',
          'config',
          'gitignore',
          'dockerignore',
          'editorconfig',
          'prettierrc',
          'eslintrc',
        ].includes(ext || '') ||
        ['dockerfile', 'makefile', 'rakefile', 'gemfile'].includes(item.name.toLowerCase())
      ) {
        return { Icon: Settings, color: '#767676' };
      }

      // Text files
      if (
        ['txt', 'log', 'readme', 'license', 'changelog', 'contributing'].includes(ext || '') ||
        ['readme', 'license', 'changelog', 'contributing'].includes(item.name.toLowerCase())
      ) {
        return { Icon: FileText, color: '#482bee' };
      }

      // Executable files
      if (['exe', 'app', 'deb', 'rpm', 'dmg', 'pkg', 'msi'].includes(ext || '')) {
        return { Icon: Wrench, color: '#5438ef' };
      }

      // Script files
      if (
        ['sh', 'bash', 'zsh', 'fish', 'bat', 'cmd', 'ps1', 'rb', 'pl', 'php'].includes(ext || '')
      ) {
        return { Icon: Terminal, color: '#4121f8' };
      }

      // Default file icon
      return { Icon: File, color: '#767676' };
    }
  }
};

export const ItemIcon: React.FC<FileIconProps> = ({ item }) => {
  const { Icon, color } = getItemIcon(item);

  return <Icon className="w-4 h-4" style={{ color }} />;
};
