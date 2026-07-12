/**
 * Licensed to the Apache Software Foundation (ASF) under one
 * or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information
 * regarding copyright ownership. The ASF licenses this file
 * to you under the Apache License, Version 2.0 (the
 * "License"); you may not use this file except in compliance
 * with the License. You may obtain a copy of the License at
 *
 * http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on an
 * "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied. See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */
package org.apache.fineract.portfolio.creditscorecard.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.apache.fineract.infrastructure.core.api.JsonCommand;
import org.apache.fineract.infrastructure.core.data.CommandProcessingResult;
import org.apache.fineract.infrastructure.core.service.DateUtils;
import org.apache.fineract.portfolio.client.domain.Client;
import org.apache.fineract.portfolio.creditscorecard.annotation.ScorecardService;
import org.apache.fineract.portfolio.creditscorecard.config.CreditScorecardClientConfig;
import org.apache.fineract.portfolio.creditscorecard.data.CreditScoreRequest;
import org.apache.fineract.portfolio.creditscorecard.data.CreditScoreResponse;
import org.apache.fineract.portfolio.creditscorecard.domain.CreditScorecard;
import org.apache.fineract.portfolio.creditscorecard.domain.CreditScorecardFeature;
import org.apache.fineract.portfolio.creditscorecard.domain.CreditScorecardFeatureRepository;
import org.apache.fineract.portfolio.creditscorecard.domain.FeatureCannotBeDeletedException;
import org.apache.fineract.portfolio.creditscorecard.domain.FeatureNotFoundException;
import org.apache.fineract.portfolio.creditscorecard.domain.CreditScorecardRepository;
import org.apache.fineract.portfolio.creditscorecard.domain.MLScorecard;
import org.apache.fineract.portfolio.creditscorecard.domain.MLScorecardFields;
import org.apache.fineract.portfolio.creditscorecard.serialization.CreditScorecardApiJsonHelper;
import org.apache.fineract.portfolio.loanaccount.domain.Loan;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.Period;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;

@Slf4j
@ScorecardService(name = "CreditScorecardWritePlatformService")
@RequiredArgsConstructor
public class CreditScorecardWritePlatformServiceImpl implements CreditScorecardWritePlatformService {

    private final CreditScorecardFeatureRepository featureRepository;
    private final CreditScorecardHttpClient httpClient;
    private final CreditScorecardClientConfig config;
    private final CreditScorecardApiJsonHelper apiJsonHelper;
    private final CreditScorecardRepository creditScorecardRepository;
    private final org.apache.fineract.portfolio.loanaccount.domain.LoanRepositoryWrapper loanRepositoryWrapper;
    private final org.apache.fineract.portfolio.loanproduct.productmix.domain.LoanProductScorecardFeatureRepository loanProductScorecardFeatureRepository;
    
    @PersistenceContext
    private EntityManager entityManager;

    @Override
    @Transactional
    public CommandProcessingResult createScoringFeature(JsonCommand command) {
        try {
            // Validate input before creating feature
            apiJsonHelper.validateFeatureForCreate(command.json());

            final CreditScorecardFeature feature = CreditScorecardFeature.fromJson(command);
            featureRepository.saveAndFlush(feature);

            return CommandProcessingResult.resourceResult(feature.getId(), command.commandId());
        } catch (Exception e) {
            throw new RuntimeException("Error creating scorecard feature", e);
        }
    }

    @Override
    @Transactional
    public CommandProcessingResult deleteScoringFeature(Long entityId) {
        try {
            final CreditScorecardFeature feature = featureRepository.findById(entityId)
                    .orElseThrow(() -> new FeatureNotFoundException(entityId));

            if (feature.isDeleted()) {
                throw new FeatureCannotBeDeletedException("error.msg.scorecard.feature.already.deleted",
                        "Scorecard feature with identifier " + entityId + " is already deleted", entityId);
            }

            feature.delete();
            featureRepository.saveAndFlush(feature);

            return CommandProcessingResult.resourceResult(entityId);
        } catch (FeatureNotFoundException | FeatureCannotBeDeletedException e) {
            throw e;
        } catch (Exception e) {
            throw new RuntimeException("Error deleting scorecard feature", e);
        }
    }

    @Override
    @Transactional
    public CommandProcessingResult updateScoringFeature(Long entityId, JsonCommand command) {
        try {
            // Validate input before updating feature
            apiJsonHelper.validateFeatureForUpdate(command.json());

            final CreditScorecardFeature feature = featureRepository.findById(entityId)
                    .orElseThrow(() -> new FeatureNotFoundException(entityId));

            feature.update(command);
            featureRepository.saveAndFlush(feature);

            return CommandProcessingResult.resourceResult(entityId, command.commandId());
        } catch (FeatureNotFoundException e) {
            throw e;
        } catch (Exception e) {
            throw new RuntimeException("Error updating scorecard feature", e);
        }
    }

    @Override
    public Loan getLoan(Long loanId) {
        return this.loanRepositoryWrapper.findOneWithNotFoundDetection(loanId);
    }

    @Override
    public CreditScorecard assessCreditRisk(Long loanId) {
        Loan loan = this.loanRepositoryWrapper.findOneWithNotFoundDetection(loanId);
        return assessCreditRisk(loan);
    }

    @Override
    public CreditScorecard assessCreditRisk(Loan loan) {
        // Fallback to extraction if no fields provided
        MLScorecardFields mlFields = extractFeaturesFromLoan(loan);
        return assessCreditRisk(loan, mlFields);
    }

    @Override
    public CreditScorecard assessCreditRisk(Loan loan, MLScorecardFields mlFields) {
        try {
            log.info("Assessing credit risk for loan ID: {}", loan.getId());

            if (mlFields == null) {
                mlFields = extractFeaturesFromLoan(loan);
            } else {
                // Merge with loan data to fill any missing Vietnam model fields
                MLScorecardFields loanFields = extractFeaturesFromLoan(loan);
                // Required fields (4 fields)
                if (mlFields.getLoanAmnt() == null) {
                    mlFields.setLoanAmnt(loanFields.getLoanAmnt());
                }
                if (mlFields.getAnnualInc() == null) {
                    mlFields.setAnnualInc(loanFields.getAnnualInc());
                }
                if (mlFields.getDti() == null) {
                    mlFields.setDti(loanFields.getDti());
                }
                if (mlFields.getPurpose() == null) {
                    mlFields.setPurpose(loanFields.getPurpose());
                }
                // Recommended fields (5 fields)
                if (mlFields.getTerm() == null) {
                    mlFields.setTerm(loanFields.getTerm());
                }
                if (mlFields.getEmpLength() == null) {
                    mlFields.setEmpLength(loanFields.getEmpLength());
                }
                if (mlFields.getHomeOwnership() == null) {
                    mlFields.setHomeOwnership(loanFields.getHomeOwnership());
                }
                if (mlFields.getDelinq2yrs() == null) {
                    mlFields.setDelinq2yrs(loanFields.getDelinq2yrs());
                }
                if (mlFields.getVerificationStatus() == null) {
                    mlFields.setVerificationStatus(loanFields.getVerificationStatus());
                }
                // Optional fields - merge if not provided
                if (mlFields.getIntRate() == null) {
                    mlFields.setIntRate(loanFields.getIntRate());
                }
                if (mlFields.getInstallment() == null) {
                    mlFields.setInstallment(loanFields.getInstallment());
                }
                if (mlFields.getOpenAcc() == null) {
                    mlFields.setOpenAcc(loanFields.getOpenAcc());
                }
                if (mlFields.getPubRec() == null) {
                    mlFields.setPubRec(loanFields.getPubRec());
                }
                if (mlFields.getRevolUtil() == null) {
                    mlFields.setRevolUtil(loanFields.getRevolUtil());
                }
                if (mlFields.getTotalAcc() == null) {
                    mlFields.setTotalAcc(loanFields.getTotalAcc());
                }
                if (mlFields.getInqLast6mths() == null) {
                    mlFields.setInqLast6mths(loanFields.getInqLast6mths());
                }
                if (mlFields.getRevolBal() == null) {
                    mlFields.setRevolBal(loanFields.getRevolBal());
                }
                if (mlFields.getMortAcc() == null) {
                    mlFields.setMortAcc(loanFields.getMortAcc());
                }
                if (mlFields.getAccOpenPast24mths() == null) {
                    mlFields.setAccOpenPast24mths(loanFields.getAccOpenPast24mths());
                }
                if (mlFields.getPctTlNvrDlq() == null) {
                    mlFields.setPctTlNvrDlq(loanFields.getPctTlNvrDlq());
                }
                if (mlFields.getNumAcctsEver120pd() == null) {
                    mlFields.setNumAcctsEver120pd(loanFields.getNumAcctsEver120pd());
                }
                if (mlFields.getTotCurBal() == null) {
                    mlFields.setTotCurBal(loanFields.getTotCurBal());
                }
                if (mlFields.getTotalRevHiLim() == null) {
                    mlFields.setTotalRevHiLim(loanFields.getTotalRevHiLim());
                }
                if (mlFields.getCollections12MthsExMed() == null) {
                    mlFields.setCollections12MthsExMed(loanFields.getCollections12MthsExMed());
                }
                
                // Merge Vietnam V3 fields
                if (mlFields.getMonthlyIr() == null) {
                    mlFields.setMonthlyIr(loanFields.getMonthlyIr());
                }
                if (mlFields.getBalance() == null) {
                    mlFields.setBalance(loanFields.getBalance());
                }
                if (mlFields.getAge() == null) {
                    mlFields.setAge(loanFields.getAge());
                }
                if (mlFields.getSex() == null) {
                    mlFields.setSex(loanFields.getSex());
                }
                if (mlFields.getJob() == null) {
                    mlFields.setJob(loanFields.getJob());
                }

            }

            // Log final Vietnam model fields being sent to ML service
            log.info("Final Vietnam model fields for loan {}: loan_amnt={}, annual_inc={}, dti={}, purpose={}, term={}, emp_length={}, home_ownership={}, delinq_2yrs={}, verification_status={}",
                    loan.getId(), mlFields.getLoanAmnt(), mlFields.getAnnualInc(), mlFields.getDti(), mlFields.getPurpose(),
                    mlFields.getTerm(), mlFields.getEmpLength(), mlFields.getHomeOwnership(), mlFields.getDelinq2yrs(), mlFields.getVerificationStatus());

            // Build request for ML service with Vietnam model defaults
            String classifier = config.getDefaultClassifier();
            String dataset = config.getDefaultDataset();
            String modelVersion = config.getDefaultModelVersion();

            // Check if Digital Footprint scoring is requested (indicated by presence of specific fields)
            if (mlFields.getBatteryLevel() != null || mlFields.getSubmissionHour() != null) {
                classifier = "VietnamDigitalFootprintV1";
                dataset = "vn_digital_footprint";
                modelVersion = "1.0.0";
                log.info("Switching to Digital Footprint model based on input fields");
            }
            
            log.info("Building credit score request with classifier={}, dataset={}, modelVersion={}", 
                    classifier, dataset, modelVersion);
            
            CreditScoreRequest request = CreditScoreRequest.builder()
                    .classifier(classifier)
                    .dataset(dataset)
                    .modelVersion(modelVersion)
                    .features(mlFields)
                    .build();

            // Call external ML service
            CreditScoreResponse response = httpClient.predictCreditScore(request);

            // Create ML scorecard entity
            MLScorecard mlScorecard = new MLScorecard();
            mlScorecard.setScorecardFields(mlFields);
            mlScorecard.setPredictionResponse(response.getProbability(), response.getLabel(), response.getRequestId());

            // Always create new scorecard to maintain history
            CreditScorecard creditScorecard = new CreditScorecard(response.getMethod(), config.getDefaultClassifier(),
                    null, // ruleBasedScorecard
                    null, // statScorecard
                    mlScorecard);
            creditScorecard.setLoan(loan);
            log.info("Creating new credit scorecard for loan ID: {}", loan.getId());

            creditScorecardRepository.saveAndFlush(creditScorecard);
            
            // Reload from database to ensure all relationships are properly loaded
            CreditScorecard savedScorecard = creditScorecardRepository.findById(creditScorecard.getId())
                    .orElse(creditScorecard);

            log.info("Credit risk assessment completed. Label: {}, Probability: {}", response.getLabel(),
                    response.getProbability());
            log.info("Saved scorecard ID: {}, ML Scorecard ID: {}", savedScorecard.getId(), 
                    savedScorecard.getMlScorecard() != null ? savedScorecard.getMlScorecard().getId() : "null");

            return savedScorecard;
        } catch (Exception e) {
            log.error("Error assessing credit risk for loan ID: {}", loan.getId(), e);
            throw new RuntimeException("Failed to assess credit risk", e);
        }
    }

    /**
     * Extracts ML features from loan data
     * Extracts features for Vietnam Credit Scoring Model
     *
     * @param loan The loan to extract features from
     * @return MLScorecardFields with extracted features
     */
    @Override
    public MLScorecardFields extractFeaturesFromLoan(Loan loan) {
        MLScorecardFields fields = new MLScorecardFields();

        // Extract basic loan information for Vietnam model
        // Required fields (4 fields)
        if (loan.getPrincipal() != null) {
            fields.setLoanAmnt(loan.getPrincipal().getAmount()); // loan_amnt
            fields.setCreditAmount(loan.getPrincipal().getAmount()); // Legacy field
        }

        // Extract annual income - this might need to come from custom fields or client data
        // For Vietnam model, we need a reasonable default if not available
        // Default: 3x loan amount (conservative estimate)
        if (loan.getPrincipal() != null) {
            BigDecimal estimatedAnnualInc = loan.getPrincipal().getAmount().multiply(BigDecimal.valueOf(3));
            fields.setAnnualInc(estimatedAnnualInc);
        } else {
            // Default to $60,000 USD if no loan amount available
            fields.setAnnualInc(BigDecimal.valueOf(60000));
        }
        // TODO: Extract from client custom fields if available

        // Calculate DTI (Debt-to-Income ratio)
        // DTI = (Total Monthly Debt Payments / Monthly Income) * 100
        // Default: 20% (conservative estimate)
        // TODO: Calculate from existing loans and income data
        fields.setDti(BigDecimal.valueOf(20.0));

        // Extract term (loan term in months)
        if (loan.getTermFrequency() != null) {
            Integer termFrequency = loan.getTermFrequency();
            // Convert to Vietnam model format: " 36 months" or " 60 months"
            if (termFrequency != null) {
                if (termFrequency <= 36) {
                    fields.setTerm(" 36 months");
                } else {
                    fields.setTerm(" 60 months");
                }
            }
            fields.setDuration(termFrequency); // Legacy field
        }

        // Extract loan purpose from product name and map to Vietnam model values
        String purpose = mapPurposeToVietnamModel(loan);
        fields.setPurpose(purpose);

        // Extract client information for Vietnam model
        Client client = loan.client();
        if (client != null) {
            // Extract employment length (emp_length)
            // TODO: Extract from client employment start date or custom fields
            // For now, default to "< 1 year"
            fields.setEmpLength("< 1 year");

            // Extract home ownership (home_ownership)
            // TODO: Extract from client address or custom fields
            // For now, default to "RENT"
            fields.setHomeOwnership("RENT");

            // Extract verification status (verification_status)
            // TODO: Extract from client verification status
            // For now, default to "Not Verified"
            fields.setVerificationStatus("Not Verified");
            
            // Extract Age from Date of Birth
            if (client.getDateOfBirth() != null) {
                java.time.LocalDate dob = client.getDateOfBirth();
                java.time.LocalDate now = java.time.LocalDate.now();
                int age = java.time.Period.between(dob, now).getYears();
                fields.setAge(age);
            } else {
                fields.setAge(30); // Default age
            }
            
            // Extract Sex from Gender
            if (client.gender() != null) {
                String genderLabel = client.gender().getLabel();
                fields.setSex(mapGenderToSex(genderLabel));
            } else {
                fields.setSex("male"); // Default
            }
            
            // Extract Job/Occupation - must match Python model's OCCUPATION_VALUES
            // Valid values: IT/Developer, Nhân viên văn phòng, Bác sĩ/Y tá, Giáo viên, etc.
            fields.setJob("Nhân viên văn phòng"); // Default: Office Worker
            
        } else {
            // Set default values if client is not available
            fields.setEmpLength("< 1 year");
            fields.setHomeOwnership("RENT");
            fields.setVerificationStatus("Not Verified");
            fields.setAge(30);
            fields.setSex("male");
            fields.setJob("Nhân viên văn phòng"); // Default: Office Worker
        }


        // Extract interest rate
        if (loan.getLoanProduct() != null && loan.getLoanProduct().getNominalInterestRatePerPeriod() != null) {
            // Convert to annual percentage
            BigDecimal interestRate = loan.getLoanProduct().getNominalInterestRatePerPeriod();
            // For simplicity, assume the rate is per period and convert to annual
            // Most loans use monthly periods, so multiply by 12
            // If term frequency is available, we could adjust this calculation
            fields.setIntRate(interestRate.multiply(BigDecimal.valueOf(12)));
        }

        // Extract installment (monthly payment)
        // This can be calculated from loan schedule, but for now we'll leave it null
        // TODO: Calculate from loan schedule if available
        // fields.setInstallment(...);

        // Optional fields - set defaults or leave null
        // These would typically come from credit bureau data or client history
        fields.setDelinq2yrs(0);
        fields.setOpenAcc(5);
        fields.setPubRec(0);
        fields.setRevolUtil(BigDecimal.valueOf(30.0));
        fields.setTotalAcc(10);
        fields.setInqLast6mths(1);
        fields.setRevolBal(BigDecimal.ZERO);
        fields.setMortAcc(0);
        fields.setAccOpenPast24mths(2);
        fields.setTotalRevHiLim(BigDecimal.ZERO);
        fields.setCollections12MthsExMed(0);
        
        // Extract/Default V3 specific fields
        // Monthly IR (Income) ~ Annual Inc / 12
        if (fields.getAnnualInc() != null) {
             fields.setMonthlyIr(fields.getAnnualInc().divide(BigDecimal.valueOf(12), 2, java.math.RoundingMode.HALF_UP));
        } else {
             fields.setMonthlyIr(BigDecimal.valueOf(5000000)); // Default 5M VND
        }
        
        // Account Balance - Estimate as 2x monthly income if unknown (reasonable savings assumption)
        // Balance = 0 causes ML model penalty, so use a reasonable estimate
        if (fields.getMonthlyIr() != null) {
            fields.setBalance(fields.getMonthlyIr().multiply(BigDecimal.valueOf(2)));
        } else {
            fields.setBalance(BigDecimal.valueOf(10000000)); // Default 10M VND
        }


        log.debug("Extracted features for loan {}: {}", loan.getId(), fields);
        return fields;
    }

    /**
     * Maps loan product name to valid purpose values for Vietnam Credit Scoring Model
     * Valid values: 'debt_consolidation', 'credit_card', 'home_improvement', 'major_purchase',
     * 'car', 'medical', 'moving', 'vacation', 'house', 'wedding', 'small_business',
     * 'renewable_energy', 'other'
     */
    private String mapPurposeToVietnamModel(Loan loan) {
        if (loan.getLoanProduct() == null || loan.getLoanProduct().getName() == null) {
            return "other"; // Default value for Vietnam model
        }

        String productName = loan.getLoanProduct().getName().toLowerCase();
        
        // Map common keywords to Vietnam model purpose values
        if (productName.contains("debt") || productName.contains("consolidation")) {
            return "debt_consolidation";
        } else if (productName.contains("credit") && productName.contains("card")) {
            return "credit_card";
        } else if (productName.contains("home") && (productName.contains("improvement") || productName.contains("repair"))) {
            return "home_improvement";
        } else if (productName.contains("major") || productName.contains("purchase")) {
            return "major_purchase";
        } else if (productName.contains("car") || productName.contains("vehicle") || productName.contains("auto")) {
            return "car";
        } else if (productName.contains("medical") || productName.contains("health")) {
            return "medical";
        } else if (productName.contains("moving") || productName.contains("relocate")) {
            return "moving";
        } else if (productName.contains("vacation") || productName.contains("travel") || productName.contains("trip")) {
            return "vacation";
        } else if (productName.contains("house") && !productName.contains("improvement")) {
            return "house";
        } else if (productName.contains("wedding") || productName.contains("marriage")) {
            return "wedding";
        } else if (productName.contains("business") || productName.contains("commercial") || productName.contains("small business")) {
            return "small_business";
        } else if (productName.contains("renewable") || productName.contains("energy") || productName.contains("solar")) {
            return "renewable_energy";
        } else {
            return "other"; // Default fallback
        }
    }

    /**
     * Maps loan product name to valid purpose values for Vietnam Credit Scoring Model
     * Valid values: 'business', 'car', 'domestic appliances', 'education', 
     * 'furniture/equipment', 'radio/TV', 'repairs', 'vacation/others'
     */
    private String mapPurposeToValidValue(Loan loan) {
        if (loan.getLoanProduct() == null || loan.getLoanProduct().getName() == null) {
            return "vacation/others"; // Default value
        }

        String productName = loan.getLoanProduct().getName().toLowerCase();
        
        // Map common keywords to valid purpose values
        if (productName.contains("business") || productName.contains("commercial")) {
            return "business";
        } else if (productName.contains("car") || productName.contains("vehicle") || productName.contains("auto")) {
            return "car";
        } else if (productName.contains("education") || productName.contains("student") || productName.contains("school")) {
            return "education";
        } else if (productName.contains("appliance") || productName.contains("domestic")) {
            return "domestic appliances";
        } else if (productName.contains("furniture") || productName.contains("equipment")) {
            return "furniture/equipment";
        } else if (productName.contains("tv") || productName.contains("radio") || productName.contains("television")) {
            return "radio/TV";
        } else if (productName.contains("repair") || productName.contains("maintenance")) {
            return "repairs";
        } else {
            return "vacation/others"; // Default fallback
        }
    }

    /**
     * Maps gender label to valid sex values for ML service
     * Valid values: 'male' or 'female'
     * 
     * Uses strict matching to avoid false positives from single-character matches
     * in words like "From", "Tomorrow", "Information", etc.
     */
    private String mapGenderToSex(String genderLabel) {
        if (genderLabel == null) {
            return "male"; // Default
        }

        String lowerLabel = genderLabel.toLowerCase();
        
        // Check for space-bounded patterns BEFORE trimming (e.g., " f ", " m ")
        if (lowerLabel.startsWith("f ") || lowerLabel.endsWith(" f") ||
            lowerLabel.startsWith("m ") || lowerLabel.endsWith(" m")) {
            // Determine which one matched
            if (lowerLabel.startsWith("f ") || lowerLabel.endsWith(" f")) {
                return "female";
            } else {
                return "male";
            }
        }
        
        // Now trim for remaining checks
        lowerLabel = lowerLabel.trim();
        
        // Check for explicit female indicators (whole words only)
        if (lowerLabel.contains("female") || lowerLabel.contains("woman") || 
            lowerLabel.equals("f") || lowerLabel.equals("f.") ||
            lowerLabel.startsWith("f.")) {
            return "female";
        }
        
        // Check for explicit male indicators (whole words only)
        if (lowerLabel.contains("male") || lowerLabel.contains("man") ||
            lowerLabel.equals("m") || lowerLabel.equals("m.") ||
            lowerLabel.startsWith("m.")) {
            return "male";
        }
        
        // Default fallback
        return "male";
    }

    @Override
    @Transactional
    public CreditScorecard assessRuleBasedCreditRisk(Loan loan, java.util.List<org.apache.fineract.portfolio.creditscorecard.domain.FeatureCriteriaScore> criteriaScores) {
        try {
            log.info("Assessing rule-based credit risk for loan ID: {}", loan.getId());

            // 1. Auto-extract scores from loan product features
            java.util.List<org.apache.fineract.portfolio.creditscorecard.domain.FeatureCriteriaScore> extractedScores = extractCriteriaScoresFromLoan(loan);
            log.info("Extracted {} criteria scores from loan product", extractedScores.size());

            // 2. Merge provided scores with extracted scores
            if (criteriaScores != null && !criteriaScores.isEmpty()) {
                log.info("Provided {} criteria scores manually", criteriaScores.size());
                
                // Use a map to merge easily by scorecardFeature.id (not LoanProductScorecardFeature.id)
                java.util.Map<Long, org.apache.fineract.portfolio.creditscorecard.domain.FeatureCriteriaScore> scoreMap = new java.util.HashMap<>();
                
                // Add extracted first - key by scorecardFeature.id
                for (org.apache.fineract.portfolio.creditscorecard.domain.FeatureCriteriaScore score : extractedScores) {
                    if (score.getFeature() != null && score.getFeature().getScorecardFeature() != null) {
                        Long scorecardFeatureId = score.getFeature().getScorecardFeature().getId();
                        scoreMap.put(scorecardFeatureId, score);
                    }
                }
                
                // Override/Add provided - also key by scorecardFeature.id
                for (org.apache.fineract.portfolio.creditscorecard.domain.FeatureCriteriaScore provided : criteriaScores) {
                    if (provided.getFeature() != null && provided.getFeature().getScorecardFeature() != null) {
                         Long scorecardFeatureId = provided.getFeature().getScorecardFeature().getId();
                         org.apache.fineract.portfolio.creditscorecard.domain.FeatureCriteriaScore existing = scoreMap.get(scorecardFeatureId);
                         if (existing != null) {
                             // Update value of existing extracted feature
                             log.info("Overriding feature '{}' (scorecardFeature.id={}) with manual value: {}", 
                                 provided.getFeature().getScorecardFeature().getName(), scorecardFeatureId, provided.getValue());
                             existing.setValue(provided.getValue());
                         } else {
                             // Add new manual feature
                             log.info("Adding manual feature '{}' (scorecardFeature.id={}) with value: {}", 
                                 provided.getFeature().getScorecardFeature().getName(), scorecardFeatureId, provided.getValue());
                             scoreMap.put(scorecardFeatureId, provided);
                         }
                    }
                }
                
                // Update the main list
                criteriaScores = new java.util.ArrayList<>(scoreMap.values());
            } else {
                // No manual scores, use extracted
                criteriaScores = extractedScores;
            }

            // Calculate overall score
            BigDecimal totalScore = BigDecimal.ZERO;
            BigDecimal totalWeight = BigDecimal.ZERO;

            for (org.apache.fineract.portfolio.creditscorecard.domain.FeatureCriteriaScore criteriaScore : criteriaScores) {
                org.apache.fineract.portfolio.loanproduct.productmix.domain.LoanProductScorecardFeature feature = criteriaScore.getFeature();
                if (feature != null && feature.getConfiguration() != null) {
                    BigDecimal weight = feature.getConfiguration().getWeightage();
                    if (weight == null) {
                        weight = BigDecimal.ONE;
                    }

                    // Calculate score based on value and feature criteria
                    String value = criteriaScore.getValue();
                    BigDecimal score = calculateFeatureScore(feature, value);
                    String color = determineColor(feature.getConfiguration(), score);

                    criteriaScore.setScore(score, color);

                    totalScore = totalScore.add(score.multiply(weight));
                    totalWeight = totalWeight.add(weight);
                }
            }

            // Calculate overall score as weighted average
            BigDecimal overallScore = BigDecimal.ZERO;
            if (totalWeight.compareTo(BigDecimal.ZERO) > 0) {
                overallScore = totalScore.divide(totalWeight, 2, java.math.RoundingMode.HALF_UP);
            }

            // Determine overall color using the first feature's configuration
            String overallColor = "green";
            if (!criteriaScores.isEmpty()) {
                org.apache.fineract.portfolio.loanproduct.productmix.domain.LoanProductScorecardFeature firstFeature = criteriaScores.get(0).getFeature();
                if (firstFeature != null && firstFeature.getConfiguration() != null) {
                    overallColor = determineColor(firstFeature.getConfiguration(), overallScore);
                } else {
                    // Fallback: use fixed thresholds if no feature config
                    if (overallScore.compareTo(new BigDecimal("70")) < 0) {
                        overallColor = "red";
                    } else if (overallScore.compareTo(new BigDecimal("85")) < 0) {
                        overallColor = "amber";
                    }
                }
            }

            // Create RuleBasedScorecard
            org.apache.fineract.portfolio.creditscorecard.domain.RuleBasedScorecard ruleBasedScorecard = new org.apache.fineract.portfolio.creditscorecard.domain.RuleBasedScorecard();
            ruleBasedScorecard.setScore(overallScore, overallColor);
            ruleBasedScorecard.setCriteriaScores(criteriaScores);

            // Link criteria scores to scorecard
            for (org.apache.fineract.portfolio.creditscorecard.domain.FeatureCriteriaScore cs : criteriaScores) {
                cs.setRuleBasedScorecard(ruleBasedScorecard);
            }

            // Always create new scorecard to maintain history
            CreditScorecard creditScorecard = new CreditScorecard("ruleBased", "ruleBased", ruleBasedScorecard, null, null);
            creditScorecard.setLoan(loan);
            log.info("Creating new credit scorecard with rule-based scoring for loan ID: {}", loan.getId());

            creditScorecard = creditScorecardRepository.saveAndFlush(creditScorecard);

            log.info("Rule-based credit risk assessment completed. Overall score: {}, Color: {}", overallScore, overallColor);

            // Detach the entity from persistence context before modifying for serialization
            // This prevents JPA from trying to persist the null loan reference
            entityManager.detach(creditScorecard);
            
            // Explicitly detach children if needed, though CascadeType.ALL usually handles it
            if (creditScorecard.getRuleBasedScorecard() != null) {
                entityManager.detach(creditScorecard.getRuleBasedScorecard());
                
                // Clear feature references in the persisted object graph to prevent circular serialization
                if (creditScorecard.getRuleBasedScorecard().getCriteriaScores() != null) {
                    java.util.List<org.apache.fineract.portfolio.creditscorecard.domain.FeatureCriteriaScore> safeList = new java.util.ArrayList<>();
                    for (org.apache.fineract.portfolio.creditscorecard.domain.FeatureCriteriaScore cs : creditScorecard.getRuleBasedScorecard().getCriteriaScores()) {
                        entityManager.detach(cs);
                        // Clear circular references to prevent StackOverflowError during GSON serialization
                        // Preserve feature name before clearing
                        if (cs.getFeature() != null && cs.getFeature().getScorecardFeature() != null && cs.getFeatureName() == null) {
                            cs.setFeatureName(cs.getFeature().getScorecardFeature().getName());
                        }
                        cs.setRuleBasedScorecard(null);
                        cs.setFeature(null);  // Clear feature to prevent circular reference
                        safeList.add(cs);
                    }
                    // Replace PersistentBag with safe ArrayList
                    creditScorecard.getRuleBasedScorecard().setCriteriaScores(safeList);
                }
            }
            
            // Clear loan reference to prevent circular serialization
            creditScorecard.setLoan(null);

            return creditScorecard;
        } catch (Exception e) {
            log.error("Error assessing rule-based credit risk for loan ID: {}", loan.getId(), e);
            throw new RuntimeException("Failed to assess rule-based credit risk", e);
        }
    }

    /**
     * Extracts criteria scores from loan product features and loan data.
     * Maps feature names to loan/client properties.
     */
    private java.util.List<org.apache.fineract.portfolio.creditscorecard.domain.FeatureCriteriaScore> extractCriteriaScoresFromLoan(Loan loan) {
        java.util.List<org.apache.fineract.portfolio.creditscorecard.domain.FeatureCriteriaScore> result = new java.util.ArrayList<>();
        
        // Get loan product with features
        org.apache.fineract.portfolio.loanproduct.domain.LoanProduct loanProduct = loan.getLoanProduct();
        if (loanProduct == null) {
            log.warn("Loan product is null for loan ID: {}", loan.getId());
            return result;
        }
        
        // Get scorecard features from loan product
        java.util.List<org.apache.fineract.portfolio.loanproduct.productmix.domain.LoanProductScorecardFeature> features = 
            loanProductScorecardFeatureRepository.findByLoanProductId(loanProduct.getId());
        
        if (features == null || features.isEmpty()) {
            log.warn("No scorecard features found for loan product ID: {}", loanProduct.getId());
            return result;
        }
        
        log.info("Found {} scorecard features for loan product", features.size());
        
        // Get client for age calculation
        org.apache.fineract.portfolio.client.domain.Client client = loan.getClient();
        
        for (org.apache.fineract.portfolio.loanproduct.productmix.domain.LoanProductScorecardFeature feature : features) {
            String featureName = feature.getScorecardFeature() != null ? feature.getScorecardFeature().getName() : null;
            String value = extractFeatureValueFromLoan(loan, client, featureName, feature);
            
            if (value != null) {
                org.apache.fineract.portfolio.creditscorecard.domain.FeatureCriteriaScore criteriaScore = 
                    new org.apache.fineract.portfolio.creditscorecard.domain.FeatureCriteriaScore(feature, value);
                result.add(criteriaScore);
                log.info("Extracted feature '{}' = '{}'", featureName, value);
            } else {
                log.warn("Could not extract value for feature: {}", featureName);
            }
        }
        
        return result;
    }
    
    /**
     * Extracts value for a specific feature from loan or client data.
     */
    private String extractFeatureValueFromLoan(Loan loan, org.apache.fineract.portfolio.client.domain.Client client, 
            String featureName, org.apache.fineract.portfolio.loanproduct.productmix.domain.LoanProductScorecardFeature feature) {
        if (featureName == null) {
            return null;
        }
        
        String normalizedName = featureName.toLowerCase().trim();
        
        // Map feature names to loan/client properties
        switch (normalizedName) {
            case "age":
                if (client != null && client.getDateOfBirth() != null) {
                    java.time.LocalDate dob = client.getDateOfBirth();
                    java.time.LocalDate now = java.time.LocalDate.now();
                    int age = java.time.Period.between(dob, now).getYears();
                    return String.valueOf(age);
                }
                return null;
                
            case "loan_amount":
            case "loanamount":
            case "principal":
            case "credit_amount":
                if (loan.getProposedPrincipal() != null) {
                    return loan.getProposedPrincipal().toString();
                }
                return null;
                
            case "term":
            case "duration":
            case "term_frequency":
                if (loan.getTermFrequency() != null) {
                    return loan.getTermFrequency().toString();
                }
                return null;
                
            case "interest_rate":
            case "annual_rate":
                // Get interest rate from loan product details
                if (loan.getLoanProductRelatedDetail() != null && loan.getLoanProductRelatedDetail().getAnnualNominalInterestRate() != null) {
                    return loan.getLoanProductRelatedDetail().getAnnualNominalInterestRate().toString();
                }
                return null;
                
            case "gender":
            case "sex":
                if (client != null && client.getGender() != null) {
                    // CodeValue.getLabel() returns the display value
                    return client.getGender().getLabel();
                }
                return null;
                
            default:
                // For unknown features, use loan amount as default or return null
                log.debug("Unknown feature name: {}, returning null", featureName);
                return null;
        }
    }

    /**
     * Calculates feature score based on value and feature criteria.
     * Criteria are sorted to prioritize more specific matches:
     * - For >= comparisons: higher thresholds are checked first
     * - For <= comparisons: lower thresholds are checked first
     * - For > comparisons: higher thresholds are checked first
     * - For < comparisons: lower thresholds are checked first
     */
    private BigDecimal calculateFeatureScore(org.apache.fineract.portfolio.loanproduct.productmix.domain.LoanProductScorecardFeature feature, String value) {
        java.util.List<org.apache.fineract.portfolio.creditscorecard.domain.FeatureCriteria> criteria = feature.getFeatureCriteria();
        
        // Debug logging
        String featureName = (feature.getScorecardFeature() != null) ? feature.getScorecardFeature().getName() : "unknown";
        log.info("calculateFeatureScore: feature='{}', value='{}', criteria count={}", 
                featureName, value, (criteria != null ? criteria.size() : 0));
        
        if (criteria != null && !criteria.isEmpty()) {
            for (org.apache.fineract.portfolio.creditscorecard.domain.FeatureCriteria fc : criteria) {
                log.info("  Criteria: '{}' -> score={}", fc.getCriteria(), fc.getScore());
            }
        }
        
        if (criteria == null || criteria.isEmpty()) {
            log.warn("No criteria found for feature '{}', returning score 0", featureName);
            return BigDecimal.ZERO;
        }

        // Try to find exact matching criteria first
        for (org.apache.fineract.portfolio.creditscorecard.domain.FeatureCriteria fc : criteria) {
            if (fc.getCriteria() != null && fc.getCriteria().equalsIgnoreCase(value)) {
                log.info("Exact match found: criteria='{}', score={}", fc.getCriteria(), fc.getScore());
                return fc.getScore() != null ? fc.getScore() : BigDecimal.ZERO;
            }
        }

        // If no exact match, try numeric comparison for range-based criteria
        try {
            BigDecimal numericValue = new BigDecimal(value);
            
            // Sort criteria by threshold to find the most specific match
            // For >= : sort descending (check higher thresholds first)
            // For <= : sort ascending (check lower thresholds first)
            // For > : sort descending (check higher thresholds first)
            // For < : sort ascending (check lower thresholds first)
            
            // Separate criteria by type
            java.util.List<org.apache.fineract.portfolio.creditscorecard.domain.FeatureCriteria> geqCriteria = new java.util.ArrayList<>();
            java.util.List<org.apache.fineract.portfolio.creditscorecard.domain.FeatureCriteria> leqCriteria = new java.util.ArrayList<>();
            java.util.List<org.apache.fineract.portfolio.creditscorecard.domain.FeatureCriteria> gtCriteria = new java.util.ArrayList<>();
            java.util.List<org.apache.fineract.portfolio.creditscorecard.domain.FeatureCriteria> ltCriteria = new java.util.ArrayList<>();
            
            for (org.apache.fineract.portfolio.creditscorecard.domain.FeatureCriteria fc : criteria) {
                String criteriaStr = fc.getCriteria();
                if (criteriaStr != null) {
                    if (criteriaStr.startsWith(">=")) {
                        geqCriteria.add(fc);
                    } else if (criteriaStr.startsWith("<=")) {
                        leqCriteria.add(fc);
                    } else if (criteriaStr.startsWith(">")) {
                        gtCriteria.add(fc);
                    } else if (criteriaStr.startsWith("<")) {
                        ltCriteria.add(fc);
                    }
                }
            }
            
            // Sort >= criteria by threshold descending (higher first)
            geqCriteria.sort((a, b) -> {
                try {
                    BigDecimal ta = new BigDecimal(a.getCriteria().substring(2).trim());
                    BigDecimal tb = new BigDecimal(b.getCriteria().substring(2).trim());
                    return tb.compareTo(ta); // descending
                } catch (Exception e) {
                    return 0;
                }
            });
            
            // Sort > criteria by threshold descending (higher first)
            gtCriteria.sort((a, b) -> {
                try {
                    BigDecimal ta = new BigDecimal(a.getCriteria().substring(1).trim());
                    BigDecimal tb = new BigDecimal(b.getCriteria().substring(1).trim());
                    return tb.compareTo(ta); // descending
                } catch (Exception e) {
                    return 0;
                }
            });
            
            // Sort <= criteria by threshold ascending (lower first)
            leqCriteria.sort((a, b) -> {
                try {
                    BigDecimal ta = new BigDecimal(a.getCriteria().substring(2).trim());
                    BigDecimal tb = new BigDecimal(b.getCriteria().substring(2).trim());
                    return ta.compareTo(tb); // ascending
                } catch (Exception e) {
                    return 0;
                }
            });
            
            // Sort < criteria by threshold ascending (lower first)
            ltCriteria.sort((a, b) -> {
                try {
                    BigDecimal ta = new BigDecimal(a.getCriteria().substring(1).trim());
                    BigDecimal tb = new BigDecimal(b.getCriteria().substring(1).trim());
                    return ta.compareTo(tb); // ascending
                } catch (Exception e) {
                    return 0;
                }
            });
            
            // Check >= criteria (sorted descending, so highest threshold first)
            for (org.apache.fineract.portfolio.creditscorecard.domain.FeatureCriteria fc : geqCriteria) {
                BigDecimal threshold = new BigDecimal(fc.getCriteria().substring(2).trim());
                if (numericValue.compareTo(threshold) >= 0) {
                    log.info("Match found: value={} >= threshold={}, score={}", numericValue, threshold, fc.getScore());
                    return fc.getScore() != null ? fc.getScore() : BigDecimal.ZERO;
                }
            }
            
            // Check > criteria (sorted descending, so highest threshold first)
            for (org.apache.fineract.portfolio.creditscorecard.domain.FeatureCriteria fc : gtCriteria) {
                BigDecimal threshold = new BigDecimal(fc.getCriteria().substring(1).trim());
                if (numericValue.compareTo(threshold) > 0) {
                    log.info("Match found: value={} > threshold={}, score={}", numericValue, threshold, fc.getScore());
                    return fc.getScore() != null ? fc.getScore() : BigDecimal.ZERO;
                }
            }
            
            // Check <= criteria (sorted ascending, so lowest threshold first)
            for (org.apache.fineract.portfolio.creditscorecard.domain.FeatureCriteria fc : leqCriteria) {
                BigDecimal threshold = new BigDecimal(fc.getCriteria().substring(2).trim());
                if (numericValue.compareTo(threshold) <= 0) {
                    log.info("Match found: value={} <= threshold={}, score={}", numericValue, threshold, fc.getScore());
                    return fc.getScore() != null ? fc.getScore() : BigDecimal.ZERO;
                }
            }
            
            // Check < criteria (sorted ascending, so lowest threshold first)
            for (org.apache.fineract.portfolio.creditscorecard.domain.FeatureCriteria fc : ltCriteria) {
                BigDecimal threshold = new BigDecimal(fc.getCriteria().substring(1).trim());
                if (numericValue.compareTo(threshold) < 0) {
                    log.info("Match found: value={} < threshold={}, score={}", numericValue, threshold, fc.getScore());
                    return fc.getScore() != null ? fc.getScore() : BigDecimal.ZERO;
                }
            }
        } catch (NumberFormatException e) {
            // Value is not numeric, skip numeric comparison
            log.debug("Value '{}' is not numeric, skipping range comparison", value);
        }

        log.info("No matching criteria found for feature='{}', value='{}', returning score 0", featureName, value);
        return BigDecimal.ZERO;
    }

    /**
     * Determines color based on score and configuration thresholds.
     */
    private String determineColor(org.apache.fineract.portfolio.creditscorecard.domain.FeatureConfiguration config, BigDecimal score) {
        if (config == null || score == null) {
            return "amber";
        }

        int scoreInt = score.intValue();

        if (config.getGreenMin() != null && config.getGreenMax() != null) {
            if (scoreInt >= config.getGreenMin() && scoreInt <= config.getGreenMax()) {
                return "green";
            }
        }

        if (config.getRedMin() != null && config.getRedMax() != null) {
            if (scoreInt >= config.getRedMin() && scoreInt <= config.getRedMax()) {
                return "red";
            }
        }

        return "amber";
    }

    @Override
    @Transactional
    public CreditScorecard assessStatCreditRisk(Loan loan, MLScorecardFields fields, String scoringModel) {
        try {
            log.info("Assessing statistical credit risk for loan ID: {} with model: {}", loan.getId(), scoringModel);

            if (fields == null) {
                fields = extractFeaturesFromLoan(loan);
            }

            // Build request for statistical scoring service
            org.apache.fineract.portfolio.creditscorecard.data.CreditScoreRequest request = org.apache.fineract.portfolio.creditscorecard.data.CreditScoreRequest.builder()
                    .classifier(scoringModel)
                    .dataset(config.getDefaultDataset())
                    .modelVersion(config.getDefaultModelVersion())
                    .features(fields)
                    .build();

            // Call external statistical scoring service
            org.apache.fineract.portfolio.creditscorecard.data.CreditScoreResponse response = httpClient.predictStatScore(request, scoringModel);

            // Create StatScorecard entity
            org.apache.fineract.portfolio.creditscorecard.domain.StatScorecard statScorecard = new org.apache.fineract.portfolio.creditscorecard.domain.StatScorecard(fields);
            statScorecard.setPredictionResponse(
                    response.getMethod() != null ? response.getMethod() : scoringModel,
                    response.getLabel(),
                    response.getProbability(),
                    null, // wilkisLambda
                    null, // pillaisTrace
                    null, // hotellingLawley
                    null  // roysGreatestRoots
            );

            // Check if scorecard already exists for this loan
            CreditScorecard creditScorecard = creditScorecardRepository.findLatestByLoanId(loan.getId()).orElse(null);

            if (creditScorecard != null) {
                creditScorecard.setScoringMethod("stat");
                creditScorecard.setScoringModel(scoringModel);
                creditScorecard.setStatScorecard(statScorecard);
                creditScorecard.setMlScorecard(null);
                creditScorecard.setRuleBasedScorecard(null);
                log.info("Updating existing credit scorecard with statistical scoring for loan ID: {}", loan.getId());
            } else {
                creditScorecard = new CreditScorecard("stat", scoringModel, null, statScorecard, null);
                creditScorecard.setLoan(loan);
                log.info("Creating new credit scorecard with statistical scoring for loan ID: {}", loan.getId());
            }

            creditScorecardRepository.saveAndFlush(creditScorecard);

            log.info("Statistical credit risk assessment completed. Method: {}, Prediction: {}", scoringModel, response.getLabel());

            return creditScorecard;
        } catch (Exception e) {
            log.error("Error assessing statistical credit risk for loan ID: {}", loan.getId(), e);
            throw new RuntimeException("Failed to assess statistical credit risk", e);
        }
    }
}

