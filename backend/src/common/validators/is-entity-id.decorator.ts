import {
  registerDecorator,
  ValidationOptions,
  ValidationArguments,
} from 'class-validator';
import { isEntityIdentifier } from '../utils/id-generator';

/**
 * Validates whether a property is a valid Entity Identifier.
 * Accepts:
 * - Canonical TypeID (e.g. "loan_01j7x8k...")
 * - Business Reference Code (e.g. "LN-260829-K8X4P9")
 * - Legacy UUID v4 (e.g. "550e8400-e29b-41d4-a716-446655440000")
 */
export function IsEntityId(
  canonicalPrefix?: string,
  referencePrefix?: string,
  validationOptions?: ValidationOptions,
) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isEntityId',
      target: object.constructor,
      propertyName: propertyName,
      options: validationOptions,
      constraints: [canonicalPrefix, referencePrefix],
      validator: {
        validate(value: any, args: ValidationArguments) {
          const [expectedCanonical, expectedRef] = args.constraints;
          return isEntityIdentifier(value, expectedCanonical, expectedRef);
        },
        defaultMessage(args: ValidationArguments) {
          const [expectedCanonical] = args.constraints;
          const label = expectedCanonical ? ` for ${expectedCanonical}` : '';
          return `${args.property} must be a valid identifier${label} (TypeID, Reference Code, or UUID)`;
        },
      },
    });
  };
}
