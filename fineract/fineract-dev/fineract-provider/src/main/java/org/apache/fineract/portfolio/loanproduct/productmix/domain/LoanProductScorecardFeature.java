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
package org.apache.fineract.portfolio.loanproduct.productmix.domain;

import jakarta.persistence.Embedded;
import jakarta.persistence.Entity;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.OneToMany;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.Collectors;
import org.apache.fineract.infrastructure.core.domain.AbstractPersistableCustom;
import org.apache.fineract.portfolio.creditscorecard.data.CreditScorecardFeatureData;
import org.apache.fineract.portfolio.creditscorecard.data.ScorecardFeatureCriteriaData;
import org.apache.fineract.portfolio.creditscorecard.domain.CreditScorecardFeature;
import org.apache.fineract.portfolio.creditscorecard.domain.FeatureConfiguration;
import org.apache.fineract.portfolio.creditscorecard.domain.FeatureCriteria;
import org.apache.fineract.portfolio.creditscorecard.service.CreditScorecardEnumerations;
import org.apache.fineract.portfolio.loanproduct.domain.LoanProduct;

@Entity
@Table(name = "m_product_loan_scorecard_feature")
public class LoanProductScorecardFeature extends AbstractPersistableCustom<Long> {

    @ManyToOne
    @JoinColumn(name = "product_loan_id")
    private LoanProduct loanProduct;

    @ManyToOne
    @JoinColumn(name = "scorecard_feature_id")
    private CreditScorecardFeature scorecardFeature;

    @Embedded
    private FeatureConfiguration configuration;

    @OneToMany(mappedBy = "loanProductScorecardFeature", orphanRemoval = true, cascade = jakarta.persistence.CascadeType.ALL)
    private List<FeatureCriteria> featureCriteria = new ArrayList<>();

    public LoanProductScorecardFeature() {
        //
    }

    public LoanProductScorecardFeature(CreditScorecardFeature scorecardFeature, BigDecimal weightage,
            Integer greenMin, Integer greenMax, Integer amberMin, Integer amberMax, Integer redMin, Integer redMax) {
        this.scorecardFeature = scorecardFeature;
        this.configuration = FeatureConfiguration.from(weightage, greenMin, greenMax, amberMin, amberMax, redMin, redMax);
    }

    public LoanProduct getLoanProduct() {
        return loanProduct;
    }

    public void setLoanProduct(LoanProduct loanProduct) {
        this.loanProduct = loanProduct;
    }

    public CreditScorecardFeature getScorecardFeature() {
        return scorecardFeature;
    }

    public void setScorecardFeature(CreditScorecardFeature scorecardFeature) {
        this.scorecardFeature = scorecardFeature;
    }

    public FeatureConfiguration getConfiguration() {
        return configuration;
    }

    public void setConfiguration(FeatureConfiguration configuration) {
        this.configuration = configuration;
    }

    public List<FeatureCriteria> getFeatureCriteria() {
        return featureCriteria;
    }

    public void setFeatureCriteria(List<FeatureCriteria> featureCriteria) {
        this.featureCriteria = featureCriteria;
    }

    public CreditScorecardFeatureData toData() {
        final Long id = this.getId();
        final Long featureId = this.scorecardFeature != null ? this.scorecardFeature.getId() : null;
        final String name = this.scorecardFeature != null ? this.scorecardFeature.getName() : null;
        
        final org.apache.fineract.infrastructure.core.data.EnumOptionData valueType = this.scorecardFeature != null
                ? this.scorecardFeature.getValueType()
                : null;
        final org.apache.fineract.infrastructure.core.data.EnumOptionData dataType = this.scorecardFeature != null
                ? this.scorecardFeature.getDataType()
                : null;
        final org.apache.fineract.infrastructure.core.data.EnumOptionData category = this.scorecardFeature != null
                ? this.scorecardFeature.getCategory()
                : null;
        final Boolean active = this.scorecardFeature != null ? this.scorecardFeature.isActive() : null;

        final FeatureConfiguration config = this.configuration;
        final BigDecimal weightage = config != null ? config.getWeightage() : null;
        final Integer greenMin = config != null ? config.getGreenMin() : null;
        final Integer greenMax = config != null ? config.getGreenMax() : null;
        final Integer amberMin = config != null ? config.getAmberMin() : null;
        final Integer amberMax = config != null ? config.getAmberMax() : null;
        final Integer redMin = config != null ? config.getRedMin() : null;
        final Integer redMax = config != null ? config.getRedMax() : null;

        final List<ScorecardFeatureCriteriaData> criteriaData = this.featureCriteria.stream()
                .map(FeatureCriteria::toData)
                .collect(Collectors.toList());

        return new CreditScorecardFeatureData(id, featureId, name, valueType, dataType, category, active, weightage, greenMin, greenMax,
                amberMin, amberMax, redMin, redMax, criteriaData, null, null, null);
    }
}
