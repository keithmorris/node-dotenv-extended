import { config } from './index';
import normalizeOptionKey from './utils/normalize-option-key';
import parsePrimitive from './utils/parse-primitive';

const reduceArguments = (prev, curr) => {
    const matches = curr.match(/^dotenv_config_(.+)=(.+)/);
    return hasMatches(matches) ? expandKeyValFromMatches(matches, prev) : prev;
};

const expandKeyValFromMatches = ([, key, value], prev) => ({
    ...prev,
    [normalizeOptionKey(key)]: parsePrimitive(value),
});

const hasMatches = (matches) => matches && matches.length >= 3;

const options = process.argv.reduce(reduceArguments, {});

config(options);
