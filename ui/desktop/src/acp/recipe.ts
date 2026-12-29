import type { RecipeDto } from '@aaif/goose-acp-client';
import { getAcpClient } from './acpConnection';
import { normalizeAcpError } from './errors';

export async function encodeRecipe(recipe: RecipeDto): Promise<string> {
  try {
    const client = await getAcpClient();
    const response = await client.goose.recipesEncode_unstable({ recipe });
    return response.deeplink;
  } catch (error) {
    throw normalizeAcpError(error, 'Failed to encode recipe');
  }
}
