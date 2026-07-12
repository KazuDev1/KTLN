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

import java.util.List;
import org.apache.fineract.infrastructure.core.api.JsonCommand;
import org.apache.fineract.infrastructure.core.data.CommandProcessingResult;
import org.apache.fineract.portfolio.creditscorecard.domain.CreditScorecard;
import org.apache.fineract.portfolio.creditscorecard.domain.FeatureCriteriaScore;
import org.apache.fineract.portfolio.creditscorecard.domain.MLScorecardFields;
import org.apache.fineract.portfolio.loanaccount.domain.Loan;

public interface CreditScorecardWritePlatformService extends CreditScorecardService {

    CommandProcessingResult createScoringFeature(JsonCommand command);

    CommandProcessingResult deleteScoringFeature(Long entityId);

    CommandProcessingResult updateScoringFeature(Long entityId, JsonCommand command);

    CreditScorecard assessCreditRisk(Long loanId);

    CreditScorecard assessCreditRisk(Loan loan);

    CreditScorecard assessCreditRisk(Loan loan, MLScorecardFields mlScorecardFields);

    /**
     * Assess credit risk using rule-based scoring method.
     * Calculates scores based on feature criteria configured on the loan product.
     *
     * @param loan The loan to assess
     * @param criteriaScores List of feature-value pairs from user input
     * @return CreditScorecard with RuleBasedScorecard populated
     */
    CreditScorecard assessRuleBasedCreditRisk(Loan loan, List<FeatureCriteriaScore> criteriaScores);

    /**
     * Assess credit risk using statistical scoring method.
     * Calls external statistical scoring service.
     *
     * @param loan The loan to assess
     * @param fields MLScorecardFields with feature data
     * @param scoringModel The statistical model to use (linearRegression, polynomialRegression, manova)
     * @return CreditScorecard with StatScorecard populated
     */
    CreditScorecard assessStatCreditRisk(Loan loan, MLScorecardFields fields, String scoringModel);

    Loan getLoan(Long loanId);

    MLScorecardFields extractFeaturesFromLoan(Loan loan);
}
